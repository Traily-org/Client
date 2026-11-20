import type { Identification } from "./photo-api";

/** One line for the player, e.g. "Pâquerette (91 %)". */
export function describeIdentification(
    identification: Identification | null,
): string {
    if (!identification) return "Identification indisponible";

    const percent = (score: number) => `${Math.round(score * 100)} %`;
    const name = (species: string, common: string | null) => common ?? species;

    if (!identification.abstained && identification.species) {
        return `${name(identification.species, identification.common_name)} (${percent(identification.confidence)})`;
    }
    const best = identification.alternatives[0];
    return best
        ? `Non reconnue, piste : ${name(best.species, best.common_name)} (${percent(best.score)})`
        : "Non reconnue";
}
