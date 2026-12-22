import { compassPoint } from '../geo/greatCircle.ts';
import { useAppStore } from '../playback/store.ts';
import { formatDegrees, formatDistance, formatLatLon } from './format.ts';
import { relativeToLaunchSite } from './launchSite.ts';

/** Live vehicle position relative to the launch site (the first sample). */
export function LaunchSiteReadout() {
  const trajectory = useAppStore((s) => s.loaded?.trajectory);
  const currentTime = useAppStore((s) => s.currentTime);
  if (!trajectory) return null;

  const { site, enu, groundRange, bearing, height } = relativeToLaunchSite(trajectory, currentTime);

  return (
    // Focusable so it can be scrolled from the keyboard when the globe is too short for it.
    <section className="readout" aria-label="Position relative to launch site" tabIndex={0}>
      <h2>From launch site</h2>
      <p className="readout-site">
        {formatLatLon(site.lat, site.lon)}, {formatDistance(site.height)} HAE
      </p>
      <dl>
        <dt>East</dt>
        <dd>{formatDistance(enu.e)}</dd>
        <dt>North</dt>
        <dd>{formatDistance(enu.n)}</dd>
        <dt>Up (ENU)</dt>
        <dd>{formatDistance(enu.u)}</dd>
        <dt>Ground range</dt>
        <dd>{formatDistance(groundRange)}</dd>
        <dt>Bearing</dt>
        <dd>{bearing === null ? '—' : `${formatDegrees(bearing)} ${compassPoint(bearing)}`}</dd>
        <dt>Height (HAE)</dt>
        <dd>{formatDistance(height)}</dd>
      </dl>
    </section>
  );
}
