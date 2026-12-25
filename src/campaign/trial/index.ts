import { measureOdds } from './odds';
import type { Odds, OddsJob } from './odds';
import { playCampaign } from './playCampaign';
import type { CampaignJob, MissionRecord } from './playCampaign';

export type TrialJob = OddsJob | CampaignJob;

/** Entry of `scripts/campaign.mjs`, which spreads the jobs over all processors. */
export function runTrial(job: TrialJob): Odds | MissionRecord[] {
  return job.kind === 'odds' ? measureOdds(job) : playCampaign(job);
}

export { CHAPTERS } from '../campaign';
