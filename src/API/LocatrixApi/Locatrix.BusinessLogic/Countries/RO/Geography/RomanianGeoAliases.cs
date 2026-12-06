using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Geography;

/// <summary>Known irregular spellings in Romanian sources. Keys are normalized (<see cref="NameNormalizer.KeyWithoutPrefix"/>).</summary>
public static class RomanianGeoAliases
{
    public static IReadOnlyDictionary<(string Level, string Key), string> Create() =>
        new Dictionary<(string, string), string>
        {
            // ANOFM: "MUN. BUC." → Bucharest
            [(GeoLevels.Nuts3, "BUC")] = "BUCURESTI",
            [(GeoLevels.Nuts3, "BUCURESTI SECTOARE")] = "BUCURESTI",
            // ANOFM 2018–2022: "SATU M." → Satu Mare
            [(GeoLevels.Nuts3, "SATU M")] = "SATU MARE",
            // DRPCIV vehicle fleet 2015–2025: spellings from before the 1993 "â" reform.
            [(GeoLevels.Nuts3, "DIMBOVITA")] = "DAMBOVITA",
            [(GeoLevels.Nuts3, "VILCEA")] = "VALCEA",
            // CNAS health insurance houses: "BISTRITA", "CARAS".
            [(GeoLevels.Nuts3, "BISTRITA")] = "BISTRITA NASAUD",
            [(GeoLevels.Nuts3, "CARAS")] = "CARAS SEVERIN",
            // Ministry of Health hospital table: "Bistriţa-N.", "Caraş-S.", "M.Bucureşti".
            [(GeoLevels.Nuts3, "BISTRITA N")] = "BISTRITA NASAUD",
            [(GeoLevels.Nuts3, "CARAS S")] = "CARAS SEVERIN",
            [(GeoLevels.Nuts3, "M BUCURESTI")] = "BUCURESTI",
            // DRPCIV's 2022 fleet workbook titles Bihor's sheet with its registration code.
            [(GeoLevels.Nuts3, "BH")] = "BIHOR",
            // Ministry of Health's lists of units with beds (2015, 2018) misspell Teleorman.
            [(GeoLevels.Nuts3, "TELEROMAN")] = "TELEORMAN",
            // Ministry of Health yearbook tables 103–110: "Caraş-Sev.".
            [(GeoLevels.Nuts3, "CARAS SEV")] = "CARAS SEVERIN",
        };
}
