using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Items;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Situr;

/// <summary>
/// One SITUR list (an <c>ExportToExcel?type=…</c> export): its type, what it lists, the columns it must have (each an
/// array of the names lists use for it) and how a row's county and candidate locality names are read.
/// </summary>
/// <param name="DuplicateKey">For lists where a repeated row is one entry (resorts): the key of a row; null: every row counts.</param>
/// <param name="Item">The record a row is in the list behind a count (ADR-0083); null: the list has no records.</param>
public sealed record SiturList(
    string Type,
    string What,
    IReadOnlyList<string[]> Columns,
    Func<SiturRow, (string County, IReadOnlyList<string> Candidates)> Locate,
    Func<SiturRow, string>? DuplicateKey = null,
    Func<SiturRow, CountedItem>? Item = null)
{
    /// <summary>The export's address.</summary>
    public string Url => SiturLists.ExportUrl + Type;

    /// <summary>The required columns the sheet lacks (each named by its first spelling); empty when it has them all.</summary>
    public IReadOnlyList<string> MissingColumns(SiturSheet sheet)
    {
        ArgumentNullException.ThrowIfNull(sheet);
        return [.. Columns.Where(names => sheet.FirstColumn(names) is null).Select(names => string.Join(" or ", names))];
    }
}

/// <summary>
/// The SITUR lists Locatrix reads (ADR-0076). Every list with a county or locality column is read; the list of tourist
/// guides (<c>listaGhizi</c>: name, certificate number, date, type) has neither, so guides are not counted per place, and
/// <c>rootaccounts</c> is a login page, not a list. Names, operators, e-mails, web addresses, registration and
/// authorisation numbers are read with the row; the records behind a count (ADR-0083) show a unit's name and operator
/// only when the operator is a legal entity (<see cref="SiturItems"/>); registration and tax numbers, e-mails and web
/// addresses are never published, the licence or certificate number is the record's reference.
/// </summary>
public static class SiturLists
{
    public const string SourceId = "situr-tourism";

    public const string ExportUrl = "https://se.situr.gov.ro/OpenData/ExportToExcel?type=";

    private static readonly string[] County = ["Județ", "Județ/Sector"];

    private static readonly string[] Locality = ["Localitate", "Localitate/Sector"];

    public static readonly SiturList Accommodation = AccommodationList("listaCazari", "classified accommodation units");

    public static readonly SiturList AccommodationStruckOff = AccommodationList("listaCazariRadiate", "accommodation units whose classification certificates were struck off");

    public static readonly SiturList AccommodationWithdrawn = AccommodationList("listaCazariRetrase", "accommodation units whose classification certificates were withdrawn");

    public static readonly SiturList FoodService = FoodList("listaAlimentatie", "classified food service units");

    public static readonly SiturList FoodServiceStruckOff = FoodList("listaAlimentatieRadiate", "food service units whose classification certificates were struck off");

    public static readonly SiturList FoodServiceWithdrawn = FoodList("listaAlimentatieRetrase", "food service units whose classification certificates were withdrawn");

    public static readonly SiturList Agencies = AgencyList("listaAgentii", "licensed travel agencies");

    public static readonly SiturList AgenciesStruckOff = AgencyList("listaAgentiiRadiate", "travel agencies whose licence or licence annex was struck off");

    public static readonly SiturList AgenciesWithdrawn = AgencyList("listaAgentiiRetrase", "travel agencies whose licence or licence annex was withdrawn");

    public static readonly SiturList InformationCentres = new(
        "listaCentreInformare", "accredited national and local tourist information and promotion centres", [["Adresă"]],
        row => SiturPlacer.CentreAddress(row["Adresă"]),
        Item: SiturItems.Centre);

    public static readonly SiturList SkiSlopes = new(
        "listaPartii", "approved ski slopes", [County, ["Amplasare"], ["Lungime (metri)"], ["Grad de dificultate"]],
        row => (row["Județ"], SiturPlacer.LocalityCandidates(row["Amplasare"])),
        Item: SiturItems.Slope);

    public static readonly SiturList Resorts = new(
        "listaStatiuni", "localities certified as tourist resorts of national or local interest", [["Denumire"], ["Tip"], County],
        row => (row["Județ"], SiturPlacer.ResortCandidates(row["Denumire"])),
        row => $"{NameNormalizer.Key(row["Județ"])}|{NameNormalizer.Key(row["Denumire"])}|{NameNormalizer.Key(row["Tip"])}",
        SiturItems.Resort);

    private static SiturList AccommodationList(string type, string what) => new(
        type, what, [["Tip unitate"], ["Tip categorie", "Categorie"], ["Număr spații"], ["Număr locuri"], ["Localitate componentă"], ["Localitate"], ["Județ"]],
        row => (row["Județ"], SiturPlacer.LocalityCandidates(row["Localitate"], row["Localitate componentă"])),
        Item: SiturItems.Accommodation);

    private static SiturList FoodList(string type, string what) => new(
        type, what, [["Tip structură"], Locality, County],
        row => (First(row, County), SiturPlacer.LocalityCandidates(First(row, Locality))),
        Item: SiturItems.FoodUnit);

    private static SiturList AgencyList(string type, string what) => new(
        type, what, [["Tip agenție"], ["Localitate"], ["Județ"]],
        row => (row["Județ"], SiturPlacer.LocalityCandidates(row["Localitate"])),
        Item: SiturItems.Agency);

    /// <summary>The first non-blank cell of the columns a list may name one way or another.</summary>
    private static string First(SiturRow row, string[] columns) => columns.Select(c => row[c]).FirstOrDefault(v => v.Length > 0) ?? "";
}
