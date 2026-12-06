using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

/// <summary>Finding the packages and files of an exam on data.gov.ro: the search, the editions of each part and their titles.</summary>
public sealed partial class ExamResultsBuilder
{
    public static bool IsFirstSessionBaccalaureate(string title)
    {
        var key = NameNormalizer.Key(title);
        return key.Contains("BACALAUREAT", StringComparison.Ordinal) && FirstSessionRegex().IsMatch(key);
    }

    /// <summary>"Rezultate Bacalaureat sesiunea 2- 2025", "… Sesiunea II 2014", "… 2018 sesiunea II", "… - sesiunea 2 - 2021".</summary>
    public static bool IsSecondSessionBaccalaureate(string title)
    {
        var key = NameNormalizer.Key(title);
        return key.Contains("BACALAUREAT", StringComparison.Ordinal) && SecondSessionRegex().IsMatch(key);
    }

    /// <summary>The exam year in a package title ("Rezultate la Evaluarea Nationala 2026" → 2026), or null.</summary>
    public static int? YearOf(string title)
    {
        var years = YearRegex().Matches(title).Select(m => int.Parse(m.Value, CultureInfo.InvariantCulture)).Distinct().ToList();
        return years.Count == 1 ? years[0] : null;
    }

    /// <summary>
    /// The file of a package to read: hosted on data.gov.ro (older packages also link to date.edu.ro, which no longer
    /// answers), in the first format of <see cref="ExamTables.Extensions"/> it offers. Null when there is none.
    /// </summary>
    public static CkanResource? FileOf(CkanPackage package) =>
        ExamTables.Extensions
            .Select(ext => package.Resources.FirstOrDefault(r =>
                r.Url.StartsWith(DataGovRo, StringComparison.OrdinalIgnoreCase) && r.Url.EndsWith(ext, StringComparison.OrdinalIgnoreCase)))
            .FirstOrDefault(r => r is not null);

    private async Task<List<CkanPackage>> SearchAsync(CkanClient ckan, CancellationToken ct)
    {
        var packages = new Dictionary<string, CkanPackage>(StringComparer.Ordinal);
        foreach (var query in spec.Queries)
        {
            foreach (var package in await ckan.PackageSearchAsync(query, $"organization:{Organization}", rows: 200, ct))
            {
                packages.TryAdd(package.Name, package);
            }
        }

        return [.. packages.Values.OrderBy(p => p.Name, StringComparer.Ordinal)];
    }

    /// <summary>
    /// The packages of one part per exam year, in the order they are tried: CC BY 4.0 first, then by name. Packages under
    /// another licence, without a single year in the title, or without a readable file on data.gov.ro are reported.
    /// </summary>
    private static Dictionary<int, List<Edition>> Discover(ExamPart part, List<CkanPackage> packages, IssueLog issues)
    {
        var editions = new Dictionary<int, List<Edition>>();
        var otherLicence = new List<string>();
        foreach (var package in packages.Where(p => part.IsPackageTitle(p.Title))
                     .OrderBy(p => Array.IndexOf(Licences, p.LicenseId) is var i && i < 0 ? int.MaxValue : i)
                     .ThenBy(p => p.Name, StringComparer.Ordinal))
        {
            if (!Licences.Contains(package.LicenseId))
            {
                otherLicence.Add($"{package.Name} ({package.LicenseId})");
                continue;
            }

            if (YearOf(package.Title) is not { } year)
            {
                issues.Info("source.year_skipped", $"{part.Name}: package {package.Name} has no single year in its title; not read.");
                continue;
            }

            if (FileOf(package) is not { } resource)
            {
                var hosts = string.Join(", ", package.Resources.Select(r => Uri.TryCreate(r.Url, UriKind.Absolute, out var u) ? u.Host : r.Url).Distinct());
                issues.Info("source.year_skipped",
                    $"{part.Name} {year}: package {package.Name} has no {string.Join("/", ExamTables.Extensions)} file on data.gov.ro (files on: {hosts}); not read.");
                continue;
            }

            (editions.TryGetValue(year, out var list) ? list : editions[year] = []).Add(new Edition(package, resource, package.LicenseId!));
        }

        if (otherLicence.Count > 0)
        {
            issues.Info("source.year_skipped", $"{part.Name}: packages not under CC BY 4.0 or OGL-ROU-1.0, not read: {string.Join(", ", otherLicence)}.");
        }

        return editions;
    }

    private sealed record Edition(CkanPackage Package, CkanResource Resource, string Licence);

    [GeneratedRegex(@"\bSESIUNEA\s*(I|1|IUNIE)\b")]
    private static partial Regex FirstSessionRegex();

    [GeneratedRegex(@"\bSESIUNEA\s*(II|2|AUGUST)\b")]
    private static partial Regex SecondSessionRegex();

    [GeneratedRegex(@"\b20\d{2}\b")]
    private static partial Regex YearRegex();
}
