using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Items;

namespace Locatrix.BusinessLogic.Sources.Osm;

/// <summary>
/// The records behind an <c>osm-count</c> value (ADR-0083): one per counted OpenStreetMap element, with its <c>name</c>,
/// the tags it was counted by, its <c>operator</c>, its address (<c>addr:*</c>) and its website, as mapped. Names are
/// those of institutions, establishments and companies (owner, 2026-12-11): a name or operator that reads as a person's
/// (a doctor's practice "Dr. …", "Cabinet …", a sole trader PFA, I.I., I.F.) is left out; an institution named after
/// someone ("Spitalul Clinic Dr. Victor Babeș", "Școala Gimnazială Ion Creangă") and a chain's name (one that some
/// counted element has as its <c>brand</c>, such as "Dr. Max") keep theirs. A doctors' practice (<c>amenity=doctors</c>) or a
/// supermarket (often a small shop named after its owner) keeps a name or operator only when it is clearly an institution's or a company's (<see cref="InstitutionLike"/>); the
/// operator of a health facility or supermarket likewise, as it is often a sole trader or a person.
/// </summary>
public static class OsmCountItems
{
    /// <summary>The note a dataset with records carries.</summary>
    public const string Note =
        "The list behind each count names the elements counted, as mapped in OpenStreetMap: their name, the tag they were counted by, their operator, address and website. A name that reads as a person's (a doctor's practice, a sole trader) is left out; the element keeps its tag and address.";

    /// <summary>Words that make a name an institution's, even when it names a person ("Spitalul … Dr. …", "Școala … Ion Creangă").</summary>
    private static readonly string[] InstitutionWords =
    [
        "SPITAL", "SPITALUL", "SCOALA", "LICEUL", "COLEGIUL", "GRADINITA", "UNIVERSITATEA", "INSTITUTUL", "CENTRUL", "SANATORIUL",
        "PREVENTORIUL", "CRESA", "SEMINARUL", "DIRECTIA", "SERVICIUL", "GRUP", "GRUPUL", "SCOLAR", "GIMNAZIUL", "ISKOLA", "OVODA",
    ];

    /// <summary>The number of elements of one count that make a shared name a chain's.</summary>
    private const int ChainElements = 5;

    /// <summary>
    /// The chains among the elements of one count: the comparison keys (<see cref="NameNormalizer.Key"/>) of their
    /// <c>brand</c> tags ("DR MAX") and the names that five or more elements share. A name or operator that contains one is a chain's, not a person's.
    /// </summary>
    public static IReadOnlySet<string> Brands(IEnumerable<OsmPoi> pois)
    {
        ArgumentNullException.ThrowIfNull(pois);
        var list = pois.ToList();
        var brands = list.Select(p => Tag(p.Tags, "brand")).OfType<string>().Select(NameNormalizer.Key);
        // A name shared by many elements of the count is a chain's, even when it carries no brand tag ("La Doi Pași").
        var repeated = list.Select(p => Tag(p.Tags, "name")).OfType<string>().Select(NameNormalizer.Key)
            .GroupBy(k => k, StringComparer.Ordinal).Where(g => g.Count() >= ChainElements).Select(g => g.Key);
        return brands.Concat(repeated).Where(k => k.Length > 0 && k is not ("DR" or "DOCTOR" or "CABINET" or "CMI" or "PFA"))
            .ToHashSet(StringComparer.Ordinal);
    }

    /// <summary>
    /// One counted element as its record; <paramref name="nameLeftOut"/> says whether a name or operator was dropped.
    /// </summary>
    /// <param name="brands">The count's chains (<see cref="Brands"/>).</param>
    public static CountedItem Item(OsmPoi poi, OsmTagFilter filter, IReadOnlySet<string> brands, out bool nameLeftOut)
    {
        ArgumentNullException.ThrowIfNull(poi);
        ArgumentNullException.ThrowIfNull(filter);
        var tags = poi.Tags;
        nameLeftOut = false;
        var name = Tag(tags, "name");
        var strictName = IsDoctorsPractice(tags) || Tag(tags, "shop") == "supermarket";
        var strictOperator = strictName || IsHealthOrSupermarket(tags);
        if (name is not null && (PersonLike(name, brands) || (strictName && !InstitutionLike(name, brands))))
        {
            name = null;
            nameLeftOut = true;
        }

        var fields = new Dictionary<string, string>(StringComparer.Ordinal);
        if (filter.MatchedBy(tags) is { } kind)
        {
            fields[ItemFields.Kind] = kind;
        }

        if (Tag(tags, "operator") is { } op)
        {
            if (PersonLike(op, brands) || (strictOperator && !InstitutionLike(op, brands)))
            {
                nameLeftOut = true;
            }
            else
            {
                fields[ItemFields.Operator] = op;
            }
        }

        if (Address(tags) is { } address)
        {
            fields[ItemFields.Address] = address;
        }

        if (Website(tags) is { } website)
        {
            fields[ItemFields.Website] = website;
        }

        return new CountedItem(name, fields.Count > 0 ? fields : null, poi.Url, poi.Key);
    }

    /// <summary>Whether an element is tagged as a doctor's practice (<c>amenity=doctors</c> or <c>healthcare=doctor</c>).</summary>
    public static bool IsDoctorsPractice(IReadOnlyDictionary<string, string> tags)
    {
        ArgumentNullException.ThrowIfNull(tags);
        return Tag(tags, "amenity") == "doctors" || Tag(tags, "healthcare") == "doctor";
    }

    /// <summary>
    /// Whether an element is a health facility (<c>amenity</c> doctors, clinic or hospital, or any <c>healthcare</c> tag) or a
    /// supermarket: their <c>operator</c> is very often a sole trader or a person, so it is shown only when clearly an institution's or a company's.
    /// </summary>
    public static bool IsHealthOrSupermarket(IReadOnlyDictionary<string, string> tags)
    {
        ArgumentNullException.ThrowIfNull(tags);
        return Tag(tags, "amenity") is "doctors" or "clinic" or "hospital" || Tag(tags, "healthcare") is not null || Tag(tags, "shop") == "supermarket";
    }

    /// <summary>
    /// Whether a name is clearly an institution's or a company's: an institution's word (hospital, centre…), a company
    /// form (SRL, SA, SC), a public body, or a chain's brand. Used for doctors' practices, which are very often named
    /// after the doctor; for them a name that is not clearly an institution's is left out.
    /// </summary>
    /// <param name="brands">The count's chains (<see cref="Brands"/>); none when null.</param>
    public static bool InstitutionLike(string name, IReadOnlySet<string>? brands = null)
    {
        var tokens = NameNormalizer.Key(name).Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (tokens.Length == 0)
        {
            return false;
        }

        var chain = brands is not null && brands.Any(b => ContainsSequence(tokens, b.Split(' ')));
        var institution = tokens.Any(t => InstitutionWords.Contains(t, StringComparer.Ordinal) || CompanyWords.Contains(t, StringComparer.Ordinal))
                          || ContainsSequence(tokens, ["S", "R", "L"]) || ContainsSequence(tokens, ["S", "A"]) || ContainsSequence(tokens, ["S", "C"]);
        return (institution || chain) && (!PersonLike(name) || tokens.Any(t => InstitutionWords.Contains(t, StringComparer.Ordinal)) || chain);
    }

    private static bool ContainsSequence(string[] tokens, string[] sequence) =>
        Enumerable.Range(0, Math.Max(0, tokens.Length - sequence.Length + 1)).Any(i => sequence.Select((s, j) => tokens[i + j] == s).All(b => b));

    /// <summary>Words of a company, a clinic operator or a public body that make a doctors' element's name an institution's.</summary>
    private static readonly string[] CompanyWords =
    [
        "SRL", "SA", "SC", "CLINICA", "POLICLINICA", "AMBULATORIUL", "LABORATOR", "LABORATORUL", "SPITALE", "CENTRU",
        "DISPENSARUL", "PRIMARIA", "CONSILIUL", "DSP", "CAS", "ASOCIATIA", "FUNDATIA",
    ];

    /// <summary>
    /// Whether a name reads as a person's rather than an institution's or a company's: a doctor's practice ("Dr. Ionescu",
    /// "Cabinet medical …", "CMI …") or a sole trader ("… PFA", "… I.I.", "… I.F.", "Întreprindere individuală"). A name
    /// with an institution's word (hospital, school, high school…) is an institution's, one that contains a chain's brand
    /// a chain's. A bare "II" is read as a numeral ("Pavilionul II"). When it cannot tell, it keeps the name.
    /// </summary>
    /// <param name="brands">The count's chains (<see cref="Brands"/>); none when null.</param>
    public static bool PersonLike(string name, IReadOnlySet<string>? brands = null)
    {
        var tokens = NameNormalizer.Key(name).Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (tokens.Length == 0 || tokens.Any(t => InstitutionWords.Contains(t, StringComparer.Ordinal)))
        {
            return false;
        }

        bool Has(params string[] sequence) =>
            Enumerable.Range(0, Math.Max(0, tokens.Length - sequence.Length + 1)).Any(i => sequence.Select((s, j) => tokens[i + j] == s).All(b => b));
        if (brands is not null && brands.Any(b => Has(b.Split(' '))))
        {
            return false;
        }

        bool EndsWith(params string[] sequence) =>
            tokens.Length >= sequence.Length && tokens.AsSpan(tokens.Length - sequence.Length).SequenceEqual(sequence);

        return tokens[0] is "CABINET" or "PSIHOTERAPEUT" or "PSIHOLOG" or "LOGOPED" or "KINETOTERAPEUT"
               || Has("CPI") || Has("C", "P", "I") || Has("C", "M", "I")
               || Has("DR") || Has("DOCTOR") || Has("CMI")
               || Has("PFA") || Has("P", "F", "A")
               || Has("INTREPRINDERE", "INDIVIDUALA") || Has("INTREPRINDERE", "FAMILIALA") || Has("PERSOANA", "FIZICA")
               || EndsWith("I", "I") || EndsWith("I", "F");
    }

    /// <summary>
    /// The address as mapped: <c>addr:full</c>, else the street (or <c>addr:place</c>) and house number, the town
    /// (<c>addr:city</c>, when not the same as the place) and the postcode, joined by ", "; null when none is mapped.
    /// </summary>
    public static string? Address(IReadOnlyDictionary<string, string> tags)
    {
        ArgumentNullException.ThrowIfNull(tags);
        if (Tag(tags, "addr:full") is { } full)
        {
            return full;
        }

        var street = Tag(tags, "addr:street") ?? Tag(tags, "addr:place");
        var number = Tag(tags, "addr:housenumber");
        var city = Tag(tags, "addr:city");
        var first = string.Join(" ", new[] { street, number }.Where(s => s is not null));
        var parts = new[] { first.Length > 0 ? first : null, city == street ? null : city, Tag(tags, "addr:postcode") }.Where(p => p is not null).ToList();
        return parts.Count > 0 ? string.Join(", ", parts) : null;
    }

    /// <summary>The element's own website (<c>website</c>, else <c>contact:website</c>) when it is an http or https address.</summary>
    public static string? Website(IReadOnlyDictionary<string, string> tags)
    {
        ArgumentNullException.ThrowIfNull(tags);
        var url = Tag(tags, "website") ?? Tag(tags, "contact:website");
        return url is not null && (url.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || url.StartsWith("http://", StringComparison.OrdinalIgnoreCase))
            ? url
            : null;
    }

    private static string? Tag(IReadOnlyDictionary<string, string> tags, string key) =>
        tags.TryGetValue(key, out var value) && value.Trim() is { Length: > 0 } text ? text : null;
}

