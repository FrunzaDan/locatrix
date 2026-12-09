using System.Collections.Frozen;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Onrc;

/// <summary>The four groups of legal forms the ONRC datasets count by (ADR-0077).</summary>
public enum OnrcFormGroup
{
    /// <summary>Companies under Law 31/1990 and the European company: SRL, SA, SNC, SCS, SCA, SE.</summary>
    Companies,

    /// <summary>Sole traders and family businesses (natural persons, OUG 44/2008 and before): PFA, II, IF, PF, AF.</summary>
    SoleTraders,

    /// <summary>Cooperatives: SC, SCE, CA and the cooperative organisations OC, OC1–OC7, OCC, OCM, OCR.</summary>
    Cooperatives,

    /// <summary>Everything else: RA, INCD, GIE, GEIE, ALT, N/A (branches of foreign firms), a blank or an unknown form.</summary>
    Other,
}

/// <summary>
/// ONRC's legal-form codes (<c>FORMA_JURIDICA</c> of <c>OD_FIRME</c>; the package has no code list for them) in the
/// four groups of <see cref="OnrcFormGroup"/>. A code not listed here counts as other and is reported.
/// </summary>
public static class OnrcForms
{
    public static readonly FrozenSet<string> Companies = new[] { "SRL", "SA", "SNC", "SCS", "SCA", "SE" }.ToFrozenSet(StringComparer.Ordinal);

    public static readonly FrozenSet<string> SoleTraders = new[] { "PFA", "II", "IF", "PF", "AF" }.ToFrozenSet(StringComparer.Ordinal);

    public static readonly FrozenSet<string> Cooperatives = new[]
    {
        "SC", "SCE", "CA", "OC", "OC1", "OC2", "OC3", "OC4", "OC5", "OC6", "OC7", "OCC", "OCM", "OCR",
    }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>Codes counted as other on purpose (not reported): state companies, institutes, groupings, other and N/A.</summary>
    public static readonly FrozenSet<string> KnownOther = new[] { "RA", "INCD", "GIE", "GEIE", "ALT", "N/A", "" }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>The grouping rule in words, for the datasets' notes.</summary>
    public const string GroupNote =
        "Legal forms as ONRC writes them (FORMA_JURIDICA) are grouped: companies = SRL, SA, SNC, SCS, SCA and SE (European company); sole traders and family businesses = PFA (authorised natural person), II (individual enterprise), IF (family enterprise), PF (natural person, before 2008) and AF (family association, before 2008); cooperatives = SC, SCE, CA and the cooperative organisations OC, OC1–OC7, OCC, OCM and OCR; other = RA (autonomous state company), INCD (national research institute), GIE and GEIE (economic interest groupings), ALT, N/A (mostly branches of firms registered abroad) and a blank form.";

    /// <summary>The group of a legal-form code, and whether the code is one this rule knows.</summary>
    public static (OnrcFormGroup Group, bool Known) GroupOf(string form)
    {
        ArgumentNullException.ThrowIfNull(form);
        var code = form.Trim();
        return Companies.Contains(code) ? (OnrcFormGroup.Companies, true)
            : SoleTraders.Contains(code) ? (OnrcFormGroup.SoleTraders, true)
            : Cooperatives.Contains(code) ? (OnrcFormGroup.Cooperatives, true)
            : (OnrcFormGroup.Other, KnownOther.Contains(code));
    }
}
