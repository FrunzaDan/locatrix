using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mf;

/// <summary>
/// One year of statements summed per place (ADR-0049 reduction, kept in the disk cache): per UAT, county and the
/// country, <see cref="Slots"/> values; per place and CAEN section, filers, employees and net turnover. County values
/// include the filers placed in the county only; the country's include every filer read (unplaced ones too).
/// </summary>
public sealed class MfYear
{
    /// <summary>Values per place: filers, filers with a net loss, then one per <see cref="MfMeasure"/>.</summary>
    public const int Slots = 2;

    public int Year { get; set; }

    /// <summary>The measures some file of the year has (others are not published for the year).</summary>
    public List<MfMeasure> Measures { get; set; } = [];

    /// <summary>Place id → [filers, loss-making filers, measures…].</summary>
    public Dictionary<string, double[]> Places { get; set; } = new(StringComparer.Ordinal);

    /// <summary>Place id → per section (A–U, in order) filers, employees, net turnover.</summary>
    public Dictionary<string, double[]> Sections { get; set; } = new(StringComparer.Ordinal);

    /// <summary>Report lines (counts and sums of rows left out or not placed); never published as values.</summary>
    public List<string> Report { get; set; } = [];

    /// <summary>Filers read (one per CUI), not in ANAF's file, placed in a county only, in no county.</summary>
    public long Filers { get; set; }

    public long NotInAnaf { get; set; }

    public long CountyOnly { get; set; }

    public long Nowhere { get; set; }

    /// <summary>Filers whose CAEN code names no CAEN Rev.2 section (their values count in no section).</summary>
    public long NoSection { get; set; }

    /// <summary>
    /// Years whose codes mix CAEN Rev.2 and Rev.3 (<see cref="CaenRev3"/>): per code as written and the sections it can
    /// mean ("4791 GN"; "4689 " for none), filers, employees and net turnover of the filers counted in no section.
    /// </summary>
    public Dictionary<string, double[]> SectionLeftOut { get; set; } = new(StringComparer.Ordinal);

    /// <summary>Tallies a filer of a mixed-code year that counts in no section (<see cref="SectionLeftOut"/>).</summary>
    public void LeaveOutOfSections(string caen, string sections, MfStatement statement)
    {
        ArgumentNullException.ThrowIfNull(caen);
        ArgumentNullException.ThrowIfNull(statement);
        var key = $"{caen.Trim()} {sections}";
        if (!SectionLeftOut.TryGetValue(key, out var values))
        {
            SectionLeftOut[key] = values = new double[3];
        }

        values[0]++;
        values[1] += statement.Values[(int)MfMeasure.Employees];
        values[2] += statement.Values[(int)MfMeasure.NetTurnover];
    }

    /// <summary>Adds a statement at a place (and its county and the country); <paramref name="section"/> -1 for none.</summary>
    public void Add(string? uat, string? county, string country, MfStatement statement, int section)
    {
        ArgumentNullException.ThrowIfNull(statement);
        foreach (var id in new[] { uat, county, country })
        {
            if (id is null)
            {
                continue;
            }

            if (!Places.TryGetValue(id, out var values))
            {
                Places[id] = values = new double[Slots + MfStatementLayout.MeasureCount];
            }

            values[0]++;
            if (statement.Values[(int)MfMeasure.NetLoss] > 0)
            {
                values[1]++;
            }

            for (var i = 0; i < MfStatementLayout.MeasureCount; i++)
            {
                values[Slots + i] += statement.Values[i];
            }

            if (section >= 0)
            {
                if (!Sections.TryGetValue(id, out var bySection))
                {
                    Sections[id] = bySection = new double[CaenSections.Letters.Count * 3];
                }

                bySection[section * 3]++;
                bySection[(section * 3) + 1] += statement.Values[(int)MfMeasure.Employees];
                bySection[(section * 3) + 2] += statement.Values[(int)MfMeasure.NetTurnover];
            }
        }
    }
}

/// <summary>Every year's <see cref="MfYear"/>, with the ANAF report lines; what the disk cache keeps.</summary>
public sealed class MfReduction
{
    public List<MfYear> Years { get; set; } = [];

    public List<string> AnafReport { get; set; } = [];

    /// <summary>The ids of the UATs the geography has (every UAT gets a value, 0 when no filer is seated there).</summary>
    public static IEnumerable<GeoEntity> Uats(GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(geography);
        return geography.AtLevel(GeoLevels.Lau).Where(u => u.ParentId is not null);
    }
}
