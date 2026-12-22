"""3-DOF point-mass equations of motion in ECEF.

Simplifications (documented in docs/simulation.md):
- Earth is treated as non-rotating, so ECEF is used as an inertial frame (no Coriolis or
  centrifugal terms). Gravity is a central inverse-square field.
- Thrust acts along the launch rail until rail exit, then along the air-relative velocity
  (an aerodynamically stable vehicle). There is no guidance and no lift.
- Wind is constant in the launch-site ENU frame. Terrain is flat at the launch-site height.
"""

import math
from dataclasses import dataclass

import numpy as np
import numpy.typing as npt

from .atmosphere import isa
from .constants import GM_EARTH
from .frames import ecef_to_geodetic, enu_basis, enu_to_ecef_vector, geodetic_to_ecef
from .scenario import ConstantDrag, Scenario

State = npt.NDArray[np.float64]
"""[x, y, z, vx, vy, vz, mass] in ECEF metres, m/s, kg."""


@dataclass(frozen=True)
class Diagnostics:
    height_m: float
    mach: float
    dynamic_pressure_pa: float
    specific_force_mps2: float
    """Magnitude of non-gravitational acceleration (what an accelerometer would read)."""


class Dynamics:
    def __init__(self, scenario: Scenario) -> None:
        launch = scenario.launch
        vehicle = scenario.vehicle
        self.launch_position = geodetic_to_ecef(launch.lat_deg, launch.lon_deg, launch.alt_m)
        el = math.radians(launch.elevation_deg)
        az = math.radians(launch.azimuth_deg)
        rail_enu = np.array(
            [math.cos(el) * math.sin(az), math.cos(el) * math.cos(az), math.sin(el)]
        )
        self.rail_direction = enu_to_ecef_vector(rail_enu, launch.lat_deg, launch.lon_deg)
        self.rail_length_m = launch.rail_length_m
        wind = scenario.environment.wind_mps
        self.wind = enu_to_ecef_vector(
            np.array([wind.e, wind.n, wind.u]), launch.lat_deg, launch.lon_deg
        )
        self.use_atmosphere = scenario.environment.atmosphere == "isa"
        self.thrust_n = vehicle.thrust_n if vehicle.propellant_mass_kg > 0 else 0.0
        self.burn_time_s = vehicle.burn_time_s if self.thrust_n > 0 else 0.0
        self.mass_flow = (
            vehicle.propellant_mass_kg / self.burn_time_s if self.burn_time_s > 0 else 0.0
        )
        self.area_m2 = vehicle.reference_area_m2
        drag = vehicle.drag
        if isinstance(drag, ConstantDrag):
            self._machs = np.array([0.0, 1.0])
            self._cds = np.array([drag.cd, drag.cd])
        else:
            self._machs = np.array([m for m, _ in drag.table])
            self._cds = np.array([cd for _, cd in drag.table])
        # Phases, advanced by the simulation loop between RK4 steps (it splits a step at burnout
        # and at rail exit, so a phase never changes inside one).
        self.on_rail = self.rail_length_m > 0
        self.burning = self.burn_time_s > 0

    def drag_coefficient(self, mach: float) -> float:
        """Cd from the table, linearly interpolated and held constant beyond its ends."""
        return float(np.interp(mach, self._machs, self._cds))

    def _forces(self, t: float, state: State) -> tuple[State, State, Diagnostics]:
        """(gravity acceleration, non-gravitational acceleration, diagnostics)."""
        r = state[0:3]
        v = state[3:6]
        mass = float(state[6])
        radius = float(np.linalg.norm(r))
        gravity = -GM_EARTH / radius**3 * r
        _, _, height = ecef_to_geodetic(float(r[0]), float(r[1]), float(r[2]))

        v_air = v - self.wind if self.use_atmosphere else v  # no air, no wind
        airspeed = float(np.linalg.norm(v_air))
        other = np.zeros(3)
        mach = 0.0
        q = 0.0
        if self.use_atmosphere:
            air = isa(height)
            mach = airspeed / air.speed_of_sound_mps
            q = 0.5 * air.density_kg_m3 * airspeed * airspeed
            if airspeed > 0:
                drag = q * self.drag_coefficient(mach) * self.area_m2
                other -= drag / mass * (v_air / airspeed)

        if self.burning:
            direction = self.rail_direction if self.on_rail or airspeed < 1e-6 else v_air / airspeed
            other += self.thrust_n / mass * direction

        specific = float(np.linalg.norm(other))
        return gravity, other, Diagnostics(height, mach, q, specific)

    def derivative(self, t: float, state: State) -> State:
        gravity, other, _ = self._forces(t, state)
        acceleration = gravity + other
        if self.on_rail:
            # The rail removes every component except along it, and stops the vehicle sinking.
            along = max(float(acceleration @ self.rail_direction), 0.0)
            acceleration = along * self.rail_direction
        mass_rate = -self.mass_flow if self.burning else 0.0
        derivative: State = np.concatenate((state[3:6], acceleration, [mass_rate]))
        return derivative

    def diagnostics(self, t: float, state: State) -> Diagnostics:
        _, _, diagnostics = self._forces(t, state)
        return diagnostics

    def distance_along_rail(self, state: State) -> float:
        return float((state[0:3] - self.launch_position) @ self.rail_direction)

    def vertical_speed(self, state: State) -> float:
        r = state[0:3]
        lat, lon, _ = ecef_to_geodetic(float(r[0]), float(r[1]), float(r[2]))
        return float(enu_basis(lat, lon)[2] @ state[3:6])
