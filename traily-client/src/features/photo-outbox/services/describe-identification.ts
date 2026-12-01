import type { Identification } from "./photo-api";

export const percent = (score: number) => `${Math.round(score * 100)} %`;

/** French name when the AI has one, the scientific name otherwise. */
export const displayName = (species: string, common: string | null) =>
    common ?? species;

/** One line for the photo: the species, or the best lead when the AI abstains. */
export function describeIdentification(
    identification: Identification | null,
): string {
    if (!identification) return "Identification indisponible";

    if (!identification.abstained && identification.species) {
        return `${displayName(identification.species, identification.common_name)} (${percent(identification.confidence)})`;
    }
    const best = identification.alternatives[0];
    return best
        ? `Non reconnue, piste : ${displayName(best.species, best.common_name)} (${percent(best.score)})`
        : "Non reconnue";
}

/** The proposals worth showing besides the lead one, at most two. */
export function otherProposals(
    identification: Identification | null,
): Identification["alternatives"] {
    if (!identification) return [];
    const lead = identification.abstained
        ? identification.alternatives[0]?.species
        : identification.species;
    return identification.alternatives
        .filter((proposal) => proposal.species !== lead)
        .slice(0, 2);
}
