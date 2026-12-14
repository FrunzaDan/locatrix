using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Sources.Ckan;

namespace Locatrix.BusinessLogic.Sources.Tabular;

/// <summary>Where a <c>table</c> or <c>points</c> file comes from (ADR-0061): an https URL, or one resource of a CKAN package.</summary>
public sealed record TabularInputSpecFile(string? Url = null, CkanInputSpecFile? Ckan = null);

/// <summary>A CKAN resource: the portal, the package, a pattern its resource must match and the licence the package must have.</summary>
/// <param name="Portal">The portal's https address, such as "https://data.gov.ro".</param>
/// <param name="Resource">
/// A regular expression (case ignored) that exactly one resource's name or file name matches; none or several fail the build.
/// It is matched with <see cref="RegexOptions.NonBacktracking"/>, so it may not use backreferences, lookarounds or atomic groups.
/// </param>
/// <param name="Licence">The package's CKAN licence id, checked on every build (a changed licence fails it).</param>
public sealed record CkanInputSpecFile(string Portal, string Package, string Resource, string Licence);

/// <summary>A downloaded input: the file, and its CKAN package when it came from one.</summary>
public sealed record TabularInputFile(RawFile File, CkanPackage? Package);

/// <summary>Checks and downloads <see cref="TabularInputSpecFile"/>s.</summary>
public static class TabularInput
{
    /// <summary>Load-time checks: exactly one of url and ckan, https addresses, a valid pattern; <paramref name="where"/> starts each problem.</summary>
    public static void Check(TabularInputSpecFile input, SpecFileChecker check, string where)
    {
        ArgumentNullException.ThrowIfNull(input);
        ArgumentNullException.ThrowIfNull(check);
        check.That((input.Url is null) != (input.Ckan is null), $"{where}needs exactly one of 'url' and 'ckan'.");
        check.That(input.Url is null || IsHttps(input.Url), $"{where}'url' must be an https address.");
        if (input.Ckan is { } ckan)
        {
            check.That(IsHttps(ckan.Portal) && !ckan.Portal.EndsWith('/'), $"{where}'portal' must be an https address without a trailing '/'.");
            check.That(!string.IsNullOrWhiteSpace(ckan.Package) && !string.IsNullOrWhiteSpace(ckan.Licence), $"{where}'package' and 'licence' must not be empty.");
            check.That(IsPattern(ckan.Resource), $"{where}'resource' is not a valid regular expression (no backreferences, lookarounds or atomic groups).");
        }
    }

    /// <summary>
    /// Downloads the input: the URL, or the one resource of the CKAN package whose name or file name matches the pattern,
    /// after checking the package's licence. The package metadata is cached under the portal's host ("data.gov.ro" →
    /// "data-gov-ro"), the file under <paramref name="sourceId"/>.
    /// </summary>
    public static async Task<TabularInputFile> ResolveAsync(IRawStore raw, string sourceId, TabularInputSpecFile input, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        ArgumentNullException.ThrowIfNull(input);
        ArgumentNullException.ThrowIfNull(issues);
        if (input.Ckan is not { } ckan)
        {
            return new TabularInputFile(await raw.GetAsync(sourceId, input.Url!, ct), null);
        }

        var client = new CkanClient(raw, PortalFolder(ckan.Portal), ckan.Portal);
        var package = await client.PackageShowAsync(ckan.Package, ct);
        CountySeries.RequireLicence(package, ckan.Licence);
        var resource = ChooseResource(package, ckan.Resource);
        var others = package.Resources.Count - 1;
        if (others > 0)
        {
            issues.Info("source.resource_skipped", $"{ckan.Package}: '{resource.Name}' read; {others} other resources do not match '{ckan.Resource}'.", ckan.Package);
        }

        return new TabularInputFile(await raw.GetAsync(sourceId, resource.Url, ct), package);
    }

    /// <summary>The one resource whose name or file name matches <paramref name="pattern"/> (case ignored); none or several throw. Public for tests.</summary>
    public static CkanResource ChooseResource(CkanPackage package, string pattern)
    {
        ArgumentNullException.ThrowIfNull(package);
        var regex = Pattern(pattern);
        var matches = package.Resources
            .Where(r => regex.IsMatch(r.Name ?? "") || regex.IsMatch(Path.GetFileName(Uri.UnescapeDataString(r.Url))))
            .ToList();
        return matches.Count switch
        {
            1 => matches[0],
            0 => throw new InvalidDataException($"{package.Name}: no resource matches '{pattern}'; resources: {string.Join("; ", package.Resources.Select(r => r.Name))}."),
            _ => throw new InvalidDataException($"{package.Name}: {matches.Count} resources match '{pattern}' ({string.Join("; ", matches.Select(r => r.Name))}); the pattern must pick one."),
        };
    }

    /// <summary>The raw-cache folder of a portal's API answers: its host with '.' as '-' ("https://data.gov.ro" → "data-gov-ro").</summary>
    public static string PortalFolder(string portal) => new Uri(portal).Host.Replace('.', '-');

    private static bool IsHttps(string url) => Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps;

    private static bool IsPattern(string pattern)
    {
        if (string.IsNullOrWhiteSpace(pattern))
        {
            return false;
        }

        try
        {
            _ = Pattern(pattern);
            return true;
        }
        catch (ArgumentException)
        {
            return false;
        }
        catch (NotSupportedException)
        {
            return false;
        }
    }

    /// <summary>
    /// The resource pattern, matched in time linear in the name, so it needs no match timeout: a timeout measures wall time
    /// and fired on a CPU-starved machine (parallel builds). A construct the engine lacks throws <see cref="NotSupportedException"/>.
    /// </summary>
    private static Regex Pattern(string pattern) =>
        new(pattern, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant | RegexOptions.NonBacktracking);
}
