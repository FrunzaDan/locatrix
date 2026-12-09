using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Sources.Ckan;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mf;

/// <summary>The filer types Locatrix reads (Research 13): the economic operators' files.</summary>
public enum MfFilerType
{
    /// <summary>WEB_UU_AN: companies filing the abbreviated balance sheet (the bulk of filers from 2015).</summary>
    Abbreviated,

    /// <summary>WEB_BL_BS_SL_AN (and the 2008–2012 WEB/WEB_AN files of the same layout): long and short balance sheets and annual reports.</summary>
    Full,

    /// <summary>WEB_IR: companies filing IFRS statements.</summary>
    Ifrs,
}

/// <summary>One data file to read: its year, filer type, URL, the URL of its column specification and the source id of its package's licence.</summary>
public sealed record MfStatementFile(int Year, MfFilerType Type, string Url, string SpecUrl, string Package, string SourceId);

/// <summary>
/// Finds the statement files on data.gov.ro (organisation <c>mfp</c>, packages <c>situatii_financiare_&lt;year&gt;</c>,
/// <c>situatii_financiare2023</c>, <c>situatii_financiare_2024_actualizat</c>; MF republished 2011–2020 files with late
/// filers in the 2020 and 2021 packages). Per year and filer type the file modified last wins, whatever package holds
/// it, and so does its column specification. Files of other filer types (NGOs, banks, insurers, brokers, pension and
/// investment funds, credit and payment institutions, the guarantee fund) are left out (Research 13).
/// </summary>
public static partial class MfStatementFiles
{
    /// <summary>The source id of a package by its CKAN licence (2008–2018 packages OGL-ROU-1.0, later ones CC BY 4.0); another licence stops the build.</summary>
    public static string SourceIdOf(CkanPackage package)
    {
        ArgumentNullException.ThrowIfNull(package);
        return package.LicenseId switch
        {
            SourceRegistry.CkanOglRou10 => MfModule.StatementsOglSourceId,
            SourceRegistry.CkanCcBy40 => MfModule.StatementsSourceId,
            _ => throw new InvalidDataException($"The licence of {package.Name} is now '{package.LicenseId ?? "none"}', not OGL-ROU-1.0 or CC BY 4.0; check it before publishing."),
        };
    }

    /// <summary>"web_uu_an2019.txt" → (2019, abbreviated, txt); "webblbsslan2009.csv" → (2009, full, csv); "web2008.txt" → (2008, full, txt); null for other files. Public for tests.</summary>
    public static (int Year, MfFilerType Type, string Extension)? Classify(string url)
    {
        ArgumentNullException.ThrowIfNull(url);
        var name = Uri.UnescapeDataString(url.Split('?')[0].Split('/')[^1]).ToLowerInvariant();
        var m = FileRegex().Match(name);
        if (!m.Success)
        {
            return null;
        }

        var kind = m.Groups["kind"].Value;
        var type = kind.StartsWith("uu", StringComparison.Ordinal) ? MfFilerType.Abbreviated
            : kind.StartsWith("ir", StringComparison.Ordinal) ? MfFilerType.Ifrs : MfFilerType.Full;
        return (int.Parse(m.Groups["year"].Value, CultureInfo.InvariantCulture), type, m.Groups["ext"].Value);
    }

    /// <summary>True for an MF statements package name.</summary>
    public static bool IsStatementsPackage(string name) => PackageRegex().IsMatch(name ?? "");

    /// <summary>The latest data file and specification per year and type over all packages. Public for tests.</summary>
    public static IReadOnlyList<MfStatementFile> Select(IEnumerable<CkanPackage> packages, Action<string> skipped)
    {
        ArgumentNullException.ThrowIfNull(packages);
        ArgumentNullException.ThrowIfNull(skipped);
        var best = new Dictionary<(int Year, MfFilerType Type, string Ext), (string Modified, string Url, string Package, string Source)>();
        foreach (var package in packages.Where(p => IsStatementsPackage(p.Name)))
        {
            var source = SourceIdOf(package);
            foreach (var resource in package.Resources)
            {
                if (Classify(resource.Url) is not { } c)
                {
                    continue;
                }

                var key = (c.Year, c.Type, c.Extension);
                var modified = resource.LastModified ?? "";
                if (!best.TryGetValue(key, out var old) || string.CompareOrdinal(modified, old.Modified) > 0)
                {
                    best[key] = (modified, resource.Url, package.Name, source);
                }
            }
        }

        var files = new List<MfStatementFile>();
        foreach (var ((year, type, ext), data) in best.Where(b => b.Key.Ext == "txt").OrderBy(b => b.Key.Year).ThenBy(b => b.Key.Type))
        {
            if (!best.TryGetValue((year, type, "csv"), out var spec))
            {
                skipped($"{year} {type}: {data.Url} has no column specification (.csv) in any package; not read.");
                continue;
            }

            files.Add(new MfStatementFile(year, type, data.Url, spec.Url, data.Package, data.Source));
        }

        return files;
    }

    [GeneratedRegex(@"^web_?(?<kind>uu_?(an)?|bl_?bs_?sl_?(an)?|ir_?(an)?|an)?_?(?<year>20\d\d)\.(?<ext>txt|csv)$", RegexOptions.CultureInvariant)]
    private static partial Regex FileRegex();

    [GeneratedRegex(@"^situatii_financiare_?20\d\d(_actualizat)?$", RegexOptions.CultureInvariant)]
    private static partial Regex PackageRegex();
}
