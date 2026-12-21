"""Classic fourth-order Runge-Kutta integration."""

from collections.abc import Callable

import numpy as np
import numpy.typing as npt

Vector = npt.NDArray[np.float64]
Derivative = Callable[[float, Vector], Vector]


def rk4_step(f: Derivative, t: float, y: Vector, dt: float) -> Vector:
    """One RK4 step of size dt from (t, y). Local error O(dt^5), global error O(dt^4)."""
    k1 = f(t, y)
    k2 = f(t + dt / 2, y + dt / 2 * k1)
    k3 = f(t + dt / 2, y + dt / 2 * k2)
    k4 = f(t + dt, y + dt * k3)
    result: Vector = y + dt / 6 * (k1 + 2 * k2 + 2 * k3 + k4)
    return result


def propagate(
    f: Derivative,
    y0: Vector,
    t0: float,
    dt: float,
    stop: Callable[[float, Vector], bool],
    max_steps: int,
) -> tuple[list[float], list[Vector]]:
    """Integrate with fixed steps until stop(t, y) is true or max_steps is reached."""
    times = [t0]
    states = [y0]
    t, y = t0, y0
    for _ in range(max_steps):
        y = rk4_step(f, t, y, dt)
        t += dt
        times.append(t)
        states.append(y)
        if stop(t, y):
            break
    return times, states
