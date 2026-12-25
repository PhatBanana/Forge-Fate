import type { Monster, MonsterAbility } from '../data/monsters';

/**
 * §239: 5.1's "makes one bite attack against a Medium or smaller target it is
 * grappling. If the attack hits, the target is also swallowed".
 *
 * An attack with none of an attack's numbers on it, because they are on the
 * Bite. So it is the Bite again, up to its damage, with the rest of the
 * Swallow's own words after it, said the way 5.1's kraken says them.
 */
const SWALLOW =
  /^The ([a-z ]+?) makes one bite attack against an? (Tiny|Small|Medium|Large|Huge) or smaller (?:target|creature) it is grappling\. If the attack hits, .*?the grapple ends\. /;

export function asSwing(monster: Pick<Monster, 'actions'>, ability: MonsterAbility): MonsterAbility {
  if (ability.toHit !== undefined || ability.save) return ability;
  const m = SWALLOW.exec(ability.desc ?? '');
  const bite = m && monster.actions.find((a) => a.name === 'Bite');
  const head = /^.*?Hit: .*? damage(?: plus \d+ \([^)]*\) [a-z]+ damage)?/s.exec(bite?.desc ?? '')?.[0];
  if (!m || !bite || !head) return ability;
  const [said, who, size] = m;
  return {
    name: ability.name,
    desc: `${head}. If the target is a ${size} or smaller creature grappled by the ${who}, that creature is swallowed, and the grapple ends. ${ability.desc.slice(said.length)}`,
    toHit: bite.toHit,
    damage: bite.damage,
    ...(ability.usage ? { usage: ability.usage } : {}),
  };
}
