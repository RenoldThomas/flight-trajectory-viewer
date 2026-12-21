import droneSurvey from '../trajectory/samples/drone-survey.csv?raw';
import glider from '../trajectory/samples/glider.csv?raw';
import soundingRocket from '../trajectory/samples/sounding-rocket.json?raw';

export interface SampleTrajectory {
  id: string;
  label: string;
  fileName: string;
  text: string;
}

/** Synthetic example trajectories bundled with the app (see docs/trajectory-format.md). */
export const SAMPLES: readonly SampleTrajectory[] = [
  {
    id: 'sounding-rocket',
    label: 'Sounding rocket',
    fileName: 'sounding-rocket.json',
    text: soundingRocket,
  },
  { id: 'glider', label: 'Glider descent', fileName: 'glider.csv', text: glider },
  { id: 'drone-survey', label: 'Drone survey', fileName: 'drone-survey.csv', text: droneSurvey },
];

export const DEFAULT_SAMPLE_ID = 'sounding-rocket';
