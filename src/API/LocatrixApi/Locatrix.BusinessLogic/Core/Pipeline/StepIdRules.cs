using Locatrix.BusinessLogic.Core.Countries;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// The id rules of datasets and overlays (ADR-0063), checked when the pipeline is put together; a break is a definition
/// error and the build stops before any download:
/// <list type="bullet">
/// <item>every id starts with its country's code (<c>ro-</c>, <see cref="CountryIds"/>): the country of the pack its
/// builder serves (<see cref="ICountrySpecific"/>, else the first pack), as spec files already must;</item>
/// <item>one id names one dataset or overlay: datasets and overlays share the step ids (<c>--only</c>, the build
/// report, the keep decisions);</item>
/// <item>a pack's former ids (<see cref="ICountryPack.FormerIds"/>) belong to its own datasets and overlays, and no
/// former id is a current id or is listed twice, so a link resolves to one entry;</item>
/// <item>no withdrawn id (<see cref="ICountryPack.WithdrawnIds"/>) is a current id.</item>
/// </list>
/// </summary>
public static class StepIdRules
{
    /// <param name="entries">Every dataset and overlay step: its id and the builder (for its country).</param>
    /// <exception cref="InvalidDataException">An id breaks a rule; the message names each.</exception>
    public static void Check(IReadOnlyList<ICountryPack> packs, IEnumerable<(string Id, object Builder)> entries)
    {
        ArgumentNullException.ThrowIfNull(packs);
        ArgumentNullException.ThrowIfNull(entries);
        if (packs.Count == 0)
        {
            return;
        }

        var problems = new List<string>();
        var countryOf = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (id, builder) in entries)
        {
            var country = builder is ICountrySpecific specific ? specific.CountryCode : packs[0].Code;
            if (!countryOf.TryAdd(id, country))
            {
                problems.Add($"the id '{id}' names two datasets or overlays.");
            }

            if (!CountryIds.BelongsTo(id, country))
            {
                problems.Add($"the id '{id}' must start with its country's code ('{CountryIds.Prefix(country)}').");
            }
        }

        var formerOwners = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var pack in packs)
        {
            problems.AddRange(pack.WithdrawnIds.Where(countryOf.ContainsKey).Select(id => $"the withdrawn id '{id}' is a current id."));
            foreach (var (id, formerIds) in pack.FormerIds)
            {
                if (!countryOf.TryGetValue(id, out var country) || country != pack.Code)
                {
                    problems.Add($"{pack.Name} lists former ids of '{id}', which is none of its datasets or overlays.");
                }

                foreach (var former in formerIds)
                {
                    if (countryOf.ContainsKey(former))
                    {
                        problems.Add($"the former id '{former}' of '{id}' is a current id.");
                    }

                    if (!formerOwners.TryAdd(former, id))
                    {
                        problems.Add($"the former id '{former}' is listed for both '{formerOwners[former]}' and '{id}'.");
                    }
                }
            }
        }

        if (problems.Count > 0)
        {
            throw new InvalidDataException("Dataset and overlay ids: " + string.Join(" ", problems));
        }
    }
}
