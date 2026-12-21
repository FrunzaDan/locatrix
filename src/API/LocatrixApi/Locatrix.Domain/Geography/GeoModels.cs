using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Geography;

public static class GeoLevels
{
    public const string Country = "country";
    public const string Nuts1 = "nuts1";
    public const string Nuts2 = "nuts2";
    public const string Nuts3 = "nuts3";
    public const string Lau = "lau";
    public const string Locality = "locality";
}

/// <summary>
/// A geographic entity with a canonical id (see ADR-0003): ISO code for countries, NUTS code for NUTS levels,
/// "&lt;CC&gt;_&lt;national code&gt;" for LAU.
/// </summary>
/// <param name="FormerIds">
/// Ids this place was published under before (ADR-0023), so links that name them still open it; null when none.
/// A former id is never the id of another entity.
/// </param>
/// <param name="MemberOf">
/// Ids of coarser places that wholly contain this one besides <paramref name="ParentId"/> (a county: its NUTS 2
/// region); null when none. Set by the country's geography code, so apps never derive it from ids.
/// </param>
public sealed record GeoEntity(
    string Id,
    string CountryCode,
    string Level,
    string Name,
    string? ParentId,
    IReadOnlyList<GeoCode> Codes,
    string? Kind = null,
    bool? Urban = null,
    IReadOnlyList<string>? FormerIds = null,
    IReadOnlyList<string>? MemberOf = null);

/// <summary>
/// One code of a place in a named scheme (ADR-0063): <c>{"scheme": "nuts", "value": "RO121"}</c>. A place's codes are
/// listed in the order its country pack declares the schemes (<c>ICountryPack.CodeSchemes</c>), only the schemes it has a
/// value in, each once.
/// </summary>
/// <param name="Scheme">
/// The code's scheme: the country's own local register (declared by its pack) or a shared one of
/// <see cref="GeoCodeSchemes"/>.
/// </param>
/// <param name="Value">The code, as the register writes it.</param>
public sealed record GeoCode(string Scheme, string Value);

/// <summary>Code schemes shared by countries (ADR-0063); a country's own local register is declared by its pack.</summary>
public static class GeoCodeSchemes
{
    /// <summary>Eurostat's NUTS code of the place or of the NUTS 3 region it lies in.</summary>
    public const string Nuts = "nuts";

    /// <summary>The place's local administrative unit code, as Eurostat's LAU lists write it.</summary>
    public const string Lau = "lau";

    /// <summary>The national code of the county (NUTS 3) a place is or lies in, as the national register numbers them.</summary>
    public const string CountyCode = "county-code";

    /// <summary>UN OCHA's P-code of the place (HDX common operational datasets).</summary>
    public const string OchaPcode = "ocha-pcode";
}

/// <summary>Builds and reads the code lists of the contract (ADR-0063).</summary>
public static class GeoCodes
{
    /// <summary>The value of <paramref name="scheme"/> in <paramref name="codes"/>; null when the place has none.</summary>
    public static string? Code(this IReadOnlyList<GeoCode> codes, string scheme)
    {
        ArgumentNullException.ThrowIfNull(codes);
        foreach (var code in codes)
        {
            if (string.Equals(code.Scheme, scheme, StringComparison.Ordinal))
            {
                return code.Value;
            }
        }

        return null;
    }

    /// <summary>
    /// The codes that have a value, in the order of <paramref name="schemes"/> (the pack's declared order); a scheme not
    /// in <paramref name="schemes"/> or given twice throws.
    /// </summary>
    public static IReadOnlyList<GeoCode> Of(IReadOnlyList<string> schemes, params (string Scheme, string? Value)[] codes)
    {
        ArgumentNullException.ThrowIfNull(schemes);
        ArgumentNullException.ThrowIfNull(codes);
        foreach (var (scheme, _) in codes)
        {
            if (!schemes.Contains(scheme, StringComparer.Ordinal))
            {
                throw new ArgumentException($"The code scheme '{scheme}' is not declared ({string.Join(", ", schemes)}).", nameof(codes));
            }
        }

        if (codes.Select(c => c.Scheme).Distinct(StringComparer.Ordinal).Count() != codes.Length)
        {
            throw new ArgumentException("A code scheme is given twice.", nameof(codes));
        }

        return [.. schemes
            .Select(s => codes.FirstOrDefault(c => string.Equals(c.Scheme, s, StringComparison.Ordinal)))
            .Where(c => !string.IsNullOrEmpty(c.Value))
            .Select(c => new GeoCode(c.Scheme, c.Value!))];
    }

    /// <summary>
    /// One line per entity whose codes break the contract: a scheme not in <paramref name="schemes"/>, a scheme twice, an
    /// empty value, or an order other than <paramref name="schemes"/>'s. Empty when every entity is right.
    /// </summary>
    public static IReadOnlyList<string> Problems(IEnumerable<GeoEntity> entities, IReadOnlyList<string> schemes)
    {
        ArgumentNullException.ThrowIfNull(entities);
        ArgumentNullException.ThrowIfNull(schemes);
        var problems = new List<string>();
        foreach (var entity in entities)
        {
            var positions = entity.Codes.Select(c => IndexOf(schemes, c.Scheme)).ToList();
            if (positions.Contains(-1))
            {
                problems.Add($"{entity.Id}: undeclared code scheme '{entity.Codes[positions.IndexOf(-1)].Scheme}'");
            }
            else if (positions.Zip(positions.Skip(1)).Any(p => p.First >= p.Second))
            {
                problems.Add($"{entity.Id}: codes not once each in the declared order ({string.Join(", ", entity.Codes.Select(c => c.Scheme))})");
            }
            else if (entity.Codes.Any(c => string.IsNullOrWhiteSpace(c.Value)))
            {
                problems.Add($"{entity.Id}: an empty code");
            }
        }

        return problems;
    }

    private static int IndexOf(IReadOnlyList<string> schemes, string scheme)
    {
        for (var i = 0; i < schemes.Count; i++)
        {
            if (string.Equals(schemes[i], scheme, StringComparison.Ordinal))
            {
                return i;
            }
        }

        return -1;
    }
}

/// <summary>
/// A place as <c>entities.json</c> publishes it: a <see cref="GeoEntity"/> without its codes, which are in the country's
/// <c>codes.json</c> (<see cref="GeoCodesArtifact"/>, contract 5), because every page loads the places and none shows the codes.
/// </summary>
/// <param name="FormerIds">As <see cref="GeoEntity.FormerIds"/>.</param>
/// <param name="MemberOf">As <see cref="GeoEntity.MemberOf"/>.</param>
public sealed record GeoPlace(
    string Id,
    string CountryCode,
    string Level,
    string Name,
    string? ParentId,
    string? Kind,
    bool? Urban,
    IReadOnlyList<string>? FormerIds,
    IReadOnlyList<string>? MemberOf)
{
    public static GeoPlace Of(GeoEntity entity)
    {
        ArgumentNullException.ThrowIfNull(entity);
        return new GeoPlace(entity.Id, entity.CountryCode, entity.Level, entity.Name, entity.ParentId, entity.Kind, entity.Urban, entity.FormerIds, entity.MemberOf);
    }
}

/// <summary>
/// The codes of a country's places in other registers: <c>geo/&lt;CC&gt;/codes.json</c> (contract 5; before, each place of
/// <c>entities.json</c> carried its own).
/// </summary>
/// <param name="SchemaVersion">The contract's version (<see cref="ContractVersion.Current"/>, ADR-0063).</param>
/// <param name="CountryCode">The country's ISO code.</param>
/// <param name="Edition">The edition of the national register, as in <c>entities.json</c>.</param>
/// <param name="Source">The address of the register file read.</param>
/// <param name="Attribution">Every required attribution of the register's sources, each once, joined with " · ".</param>
/// <param name="Licence">The file's own licence; null: each source's licence applies.</param>
/// <param name="Sources">Each source of the register once.</param>
/// <param name="Contents">What the file holds: one entry of type <c>geography</c>, the country's code.</param>
/// <param name="Disclaimer">The data disclaimer the web app shows and writes into every download.</param>
/// <param name="Places">Every place of <c>entities.json</c>, in its order; one without codes has an empty list.</param>
public sealed record GeoCodesArtifact(
    int SchemaVersion,
    string CountryCode,
    string Edition,
    string Source,
    string Attribution,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] LicenceRef? Licence,
    IReadOnlyList<CreditSource> Sources,
    IReadOnlyList<CreditContent> Contents,
    string Disclaimer,
    IReadOnlyList<PlaceCodes> Places);

/// <param name="Id">The place's canonical id.</param>
/// <param name="Codes">Its codes, in the pack's order, only the schemes it has a value in.</param>
public sealed record PlaceCodes(string Id, IReadOnlyList<GeoCode> Codes);

/// <summary>
/// Published geography reference artifact (geo/&lt;CC&gt;/entities.json). Its credits come after the ids and before the
/// entities, in the shape of the other published files (ADR-0025, 2026-12-04 amendments).
/// </summary>
/// <param name="SchemaVersion">The contract's version (<see cref="ContractVersion.Current"/>, ADR-0063).</param>
/// <param name="CountryCode">The country's ISO code.</param>
/// <param name="Edition">The edition of the national register the entities come from (e.g. "SIRUTA 2026-S1").</param>
/// <param name="Source">The address of the register file read.</param>
/// <param name="Attribution">Every required attribution of the register's sources, each once, joined with " · ".</param>
/// <param name="Licence">The file's own licence; null: each source's licence applies.</param>
/// <param name="Sources">Each source of the register once.</param>
/// <param name="Contents">What the file holds: one entry of type <c>geography</c>, the country's code.</param>
/// <param name="Disclaimer">The data disclaimer the web app shows and writes into every download.</param>
/// <param name="Entities">The places, coarse levels first.</param>
public sealed record GeographyArtifact(
    int SchemaVersion,
    string CountryCode,
    string Edition,
    string Source,
    string Attribution,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] LicenceRef? Licence,
    IReadOnlyList<CreditSource> Sources,
    IReadOnlyList<CreditContent> Contents,
    string Disclaimer,
    IReadOnlyList<GeoPlace> Entities);
