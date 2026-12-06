using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.Domain.Geography;
namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

/// <summary>
/// Candidates per UAT, county and country for one exam year, with the schools that could only be placed in their
/// county (by the SIIIR prefix) and those that could not be placed at all.
/// </summary>
public sealed record ExamGeography(
    IReadOnlyDictionary<string, ExamTally> ByGeo,
    IReadOnlyDictionary<string, int> UnmatchedSchools,
    int CandidatesUnmatched,
    IReadOnlyDictionary<string, int> CandidatesByFallbackYear)
{
    /// <summary>Schools (SIIIR code → candidates) in no UAT, counted in the county their code starts with.</summary>
    public IReadOnlyDictionary<string, int> CountyOnlySchools { get; init; } = new Dictionary<string, int>(StringComparer.Ordinal);

    /// <summary>Candidates counted in a county but in no UAT: those of <see cref="CountyOnlySchools"/> and of county-only files.</summary>
    public int CandidatesCountyOnly { get; init; }

    /// <summary>The tallies of the candidates counted in a county but in no UAT, per county id.</summary>
    public IReadOnlyDictionary<string, ExamTally> CountyOnlyByCounty { get; init; } = new Dictionary<string, ExamTally>(StringComparer.Ordinal);
}

/// <summary>Places a parsed exam file: adds the schools' tallies up per UAT, county and country.</summary>
public static class ExamAggregation
{
    /// <summary>
    /// Adds up school tallies per UAT (school → SIRUTA locality → UAT) and per county (all the county's candidates,
    /// whatever the size of their UAT). With <paramref name="countyByPrefix"/>, a school in no UAT counts in the county its
    /// SIIIR code starts with (<see cref="SchoolDirectory.CheckCountyPrefix"/>). A file that names counties instead of
    /// schools adds to the counties only. The national value is the file's total: every candidate, placed or not.
    /// </summary>
    public static ExamGeography Aggregate(ExamFile file, SchoolDirectory schools, string schoolYear, GeographyReference geography, bool countyByPrefix = false)
    {
        var byGeo = new Dictionary<string, ExamTally>(StringComparer.Ordinal);
        var unmatched = new Dictionary<string, int>(StringComparer.Ordinal);
        var countyOnly = new Dictionary<string, int>(StringComparer.Ordinal);
        var countyOnlyByCounty = new Dictionary<string, ExamTally>(StringComparer.Ordinal);
        var fallback = new Dictionary<string, int>(StringComparer.Ordinal);
        int candidatesUnmatched = 0, candidatesCountyOnly = 0;
        foreach (var (code, tally) in file.BySchool)
        {
            var found = schools.Locate(code, schoolYear);
            var uat = found is { } f ? geography.MunicipalityOf(f.Siruta) : null;
            if (uat is null)
            {
                if (countyByPrefix && SchoolDirectory.CountyOfCode(code, geography) is { } county)
                {
                    Add(county.Id, tally);
                    countyOnlyByCounty[county.Id] = countyOnlyByCounty.GetValueOrDefault(county.Id, ExamTally.Zero) + tally;
                    countyOnly[code] = tally.Enrolled;
                    candidatesCountyOnly += tally.Enrolled;
                    continue;
                }

                var key = found is { } g ? $"{code} (SIRUTA {g.Siruta})" : code;
                unmatched[key] = tally.Enrolled;
                candidatesUnmatched += tally.Enrolled;
                continue;
            }

            if (found!.Value.SchoolYear != schoolYear)
            {
                fallback[found.Value.SchoolYear] = fallback.GetValueOrDefault(found.Value.SchoolYear) + tally.Enrolled;
            }

            Add(uat.Id, tally);
            if (uat.ParentId is { } parent)
            {
                Add(parent, tally);
            }
        }

        foreach (var (name, tally) in file.ByCountyName)
        {
            if (geography.Matcher.MatchName(GeoLevels.Nuts3, name).Entity is { } county)
            {
                Add(county.Id, tally);
                countyOnlyByCounty[county.Id] = countyOnlyByCounty.GetValueOrDefault(county.Id, ExamTally.Zero) + tally;
                candidatesCountyOnly += tally.Enrolled;
            }
            else
            {
                unmatched[$"county '{name}'"] = tally.Enrolled;
                candidatesUnmatched += tally.Enrolled;
            }
        }

        byGeo[geography.CountryCode] = file.Total;
        return new ExamGeography(byGeo, unmatched, candidatesUnmatched, fallback)
        {
            CountyOnlySchools = countyOnly,
            CandidatesCountyOnly = candidatesCountyOnly,
            CountyOnlyByCounty = countyOnlyByCounty,
        };

        void Add(string geo, ExamTally tally) => byGeo[geo] = byGeo.GetValueOrDefault(geo, ExamTally.Zero) + tally;
    }
}
