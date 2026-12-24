import { optionsHeld } from '../data/classOptions';
import { featById } from '../data/feats';
import type { BuildContext } from './character';

export const concentrationAdvantageOf = (ctx: Pick<BuildContext, 'build' | 'featIds'>): string | undefined =>
  [...optionsHeld(ctx.build), ...[...ctx.featIds].map((id) => featById(id, ctx.build.ruleset))]
    .find((record) => record?.concentrationAdvantage)?.name;
