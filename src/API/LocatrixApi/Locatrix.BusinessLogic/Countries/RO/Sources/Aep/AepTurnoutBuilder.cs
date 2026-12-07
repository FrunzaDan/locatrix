using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;

/// <summary>
/// Election turnout per UAT for one election type (ADR-0048, sensitivity civic, no direction, never ranked): voters on
/// the permanent lists, voters who came (every list) and AEP's turnout (voters ÷ permanent-list voters), from AEP's
/// polling-station files (<see cref="AepElections.Turnout"/>). Counties and the country are sums of their UATs; stations
/// abroad and stations that match no UAT are reported, never placed.
/// </summary>
public sealed class AepTurnoutBuilder(string type) : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    public const string ElectionsJson = "https://prezenta.roaep.ro/history/data/json/elections.json";

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    private readonly IReadOnlyList<AepElectionFile> _files = AepElections.Turnout[type];

    public string DatasetId => $"ro-turnout-{type}";

    /// <summary>
    /// Turnout is a percentage of the permanent lists, yet AEP's own definition divides every list's voters by them, so places
    /// above 100 % are published as AEP's files give them (never capped or dropped): one warning per dataset, ADR-0055 amendment.
    /// </summary>
    public DatasetChecks Checks => new(DatasetId, [],
        [new RangeCheck([.. _files.Select(f => (f.Round.Length > 0 ? f.Round + "_" : "") + "turnout").Distinct(StringComparer.Ordinal)],
            0, 100, null, IssueSeverity.Warning, NamedPlaces)],
        [], [], Indicators(type, _files).ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal));

    /// <summary>How many of the highest places the turnout issue names.</summary>
    public const int NamedPlaces = 10;

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators(type, _files).Select(i => i.Id)];

    /// <summary>The three indicators of each round of an election type ("r1_turnout"; "turnout" when it has no rounds).</summary>
    public static IReadOnlyList<IndicatorDefinition> Indicators(string type, IReadOnlyList<AepElectionFile> files)
    {
        ArgumentNullException.ThrowIfNull(files);
        var name = AepElections.TypeName(type);
        var list = new List<IndicatorDefinition>();
        foreach (var round in files.Select(f => f.Round).Distinct(StringComparer.Ordinal))
        {
            var prefix = round.Length > 0 ? round + "_" : "";
            var what = round switch
            {
                "r1" => $"{name}, first round",
                "r2" => $"{name}, second round",
                _ => name,
            };
            list.Add(new IndicatorDefinition(prefix + "registered", $"Voters on the permanent lists, {what}",
                $"Voters on the permanent electoral lists of the polling stations in the place ({what}), as AEP's files record them; county and national values are sums of the UATs.",
                "voters", Aggregation.Sum, 0, CountyAndCountry) with
            { Sensitivity = IndicatorSensitivity.Civic });
            list.Add(new IndicatorDefinition(prefix + "voters", $"Voters who voted, {what}",
                $"Voters who came to vote at the polling stations in the place ({what}), on every list (permanent, supplementary, special ballot box); county and national values are sums of the UATs.",
                "voters", Aggregation.Sum, 0, CountyAndCountry) with
            { Sensitivity = IndicatorSensitivity.Civic });
            list.Add(new IndicatorDefinition(prefix + "turnout", $"Turnout, {what}",
                $"Turnout as AEP defines it ({what}): voters on every list ÷ voters on the permanent lists × 100.",
                "%", Aggregation.None, 2, [], "Voters who voted ÷ voters on the permanent lists × 100, from the sums of the place's polling stations (computed by Locatrix).")
                with
            { Sensitivity = IndicatorSensitivity.Civic });
        }

        return list;
    }

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var localities = await UatLocalities.LoadAsync(context.Raw, context.Geography, ct);
        var observations = new List<Observation>();
        var urls = new List<string>();
        var retrieved = DateTimeOffset.MinValue;
        var notes = new List<string>
        {
            "Turnout is AEP's: voters who came to vote, on every list (permanent, supplementary, special ballot box), divided by the voters on the permanent lists of the same polling stations.",
            "Each place's values are sums of its polling stations, matched to the UAT by SIRUTA code (a village's code to its UAT; Bucharest's sectors to Bucharest), or by name where a file has no codes; county and national values are sums of the UATs (computed by Locatrix).",
            "Stations abroad and postal votes belong to no UAT: they are not in any value here, and the build report gives their counts, so national values are below AEP's national totals.",
            "Turnout above 100 % is published as AEP's files give it, never capped or dropped; the build report counts it per election year and names the highest places. AEP's files do not state why a place is above 100 %: cause not stated by the source.",
            "What the law allows (not a cause of any place's value): under Law 208/2015 on electing the Senate and the Chamber of Deputies, a voter may vote at any polling station of the constituency where they have their domicile or residence (Article 84(1)), a voter missing from the permanent list of the station can be entered on its supplementary list (Article 84(4)), and a station's electoral bureau may take a special ballot box to a voter who cannot travel for illness or disability (Article 85(10)) (legislatie.just.ro, consolidated text read 2026-12-07).",
            "Civic data: shown in full, in neutral colours, never ranked or called better or worse (ADR-0048).",
        };
        foreach (var file in _files)
        {
            var label = $"{file.Name} ({file.Year})";
            var stations = new List<AepStation>();
            foreach (var url in await ResolveAsync(ckan, file, ct))
            {
                var raw = await context.Raw.GetAsync(file.SourceId, url, ct);
                urls.Add(url);
                retrieved = raw.RetrievedAt > retrieved ? raw.RetrievedAt : retrieved;
                if (file.Layout.Xls)
                {
                    // Excel files are read whole anyway; their row count shows a file cut at Excel 95's limit.
                    var rows = AepTurnout.Rows(raw.OpenRead, xls: true).ToList();
                    var read = AepTurnout.ReadStations(rows, file.Layout, context.Issues, label);
                    stations.AddRange(AepTurnout.DropCutCounty(read, rows.Count - 1, context.Issues, label));
                }
                else
                {
                    stations.AddRange(AepTurnout.ReadStations(AepTurnout.Rows(raw.OpenRead, xls: false), file.Layout, context.Issues, label));
                }
            }

            context.RowsRead += stations.Count;
            var result = AepTurnout.AddUp(stations, context, label, localities);
            var prefix = file.Round.Length > 0 ? file.Round + "_" : "";
            observations.AddRange(AepTurnout.Observations(result, prefix + "registered", prefix + "voters", prefix + "turnout", file.Year, context));
            notes.Add($"{file.Year}: {file.Name}, election day {file.Date}.");
            if (file.Note is not null)
            {
                notes.Add(file.Note);
            }

            if (file.Package is null)
            {
                await CompareWithAepAsync(context, file, result, ct);
            }
        }

        if (_files.Any(f => f.Package is null))
        {
            notes.Add($"{string.Join(", ", _files.Where(f => f.Package is null).Select(f => f.Year).Distinct(StringComparer.Ordinal))}: the files come from AEP's site prezenta.roaep.ro, which states no licence (recorded as \"licence not stated\").");
        }

        var name = AepElections.TypeName(type);
        var draft = new DatasetDraft(
            DatasetId,
            $"Election turnout per municipality: {name} (AEP)",
            $"Voters on the permanent lists, voters who voted and turnout per municipality, town and commune for every {name} with a polling-station file from AEP ({string.Join(", ", _files.Select(f => f.Year).Distinct(StringComparer.Ordinal))}).",
            Categories.Civic, ["elections", "turnout", type, "uat"],
            [.. _files.Select(f => f.SourceId).Distinct(StringComparer.Ordinal)], TemporalResolution.Annual, "After each election",
            Indicators(type, _files), urls, retrieved, null, notes);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// The files' URLs: on prezenta.roaep.ro as given; on data.gov.ro the package resources ending in the file names, after
    /// checking the licence (old resources are listed as http://, read over https://).
    /// </summary>
    private static async Task<List<string>> ResolveAsync(CkanClient ckan, AepElectionFile file, CancellationToken ct)
    {
        if (file.Package is null)
        {
            return [file.File, .. file.MoreFiles];
        }

        var package = await ckan.PackageShowAsync(file.Package, ct);
        CountySeries.RequireLicence(package, file.CkanLicence);
        var urls = new List<string>();
        foreach (var name in file.MoreFiles.Prepend(file.File))
        {
            var resource = package.Resources.FirstOrDefault(r => Uri.UnescapeDataString(r.Url).EndsWith("/" + name, StringComparison.OrdinalIgnoreCase))
                ?? throw new InvalidDataException($"{file.Package} has no resource '{name}'.");
            urls.Add(resource.Url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ? "https://" + resource.Url["http://".Length..] : resource.Url);
        }

        return urls;
    }

    /// <summary>
    /// Compares the file's totals (every station, abroad included) with AEP's own national figures in prezenta.roaep.ro's
    /// list of elections (voters "LT", permanent-list voters "initial_count_lp"), and reports both.
    /// </summary>
    internal static async Task CompareWithAepAsync(BuildContext context, AepElectionFile file, AepTurnoutResult result, CancellationToken ct)
    {
        RawFile list;
        try
        {
            list = await context.Raw.GetAsync(SourceRegistry.AepPrezenta.Id, ElectionsJson, ct);
        }
        catch (SourceUnavailableException e)
        {
            context.Issues.Warning(IssueCodes.SourceHttpError, $"AEP's list of elections could not be read ({e.Message}); {file.Name} not compared with AEP's totals.", file.Year);
            return;
        }

        var slug = new Uri(file.File).Segments[1].TrimEnd('/');
        if (FindTotals(list.ReadAllBytes(), slug) is not { } aep)
        {
            context.Issues.Warning(IssueCodes.SourceMissingPeriod, $"AEP's list of elections has no entry for '{slug}'; {file.Name} not compared with AEP's totals.", file.Year);
            return;
        }

        var message = string.Create(CultureInfo.InvariantCulture,
            $"{file.Name}: the stations of the file add up to {result.FileTotal.Voters:N0} voters and {result.FileTotal.Registered:N0} on the permanent lists; AEP's list of elections gives {aep.Voters:N0} voters{(aep.Registered is { } registered ? $" and {registered:N0} on the permanent lists" : " (no count of the permanent lists)")} (turnout {aep.Presence:0.00} %).");
        var close = Math.Abs(result.FileTotal.Voters - aep.Voters) <= 0.001 * aep.Voters;
        if (close)
        {
            context.Issues.Info("source.national_total", message, file.Year);
        }
        else
        {
            context.Issues.Warning(IssueCodes.ValueOutOfRange, message, file.Year);
        }
    }

    /// <summary>
    /// AEP's national voters, permanent-list voters (null when the entry has none, as for 2019) and turnout for the election
    /// at <paramref name="slug"/>; null when not listed. Public for tests.
    /// </summary>
    public static (double Voters, double? Registered, double Presence)? FindTotals(byte[] electionsJson, string slug)
    {
        using var document = JsonDocument.Parse(electionsJson);
        foreach (var election in document.RootElement.EnumerateArray())
        {
            if (election.TryGetProperty("link", out var link) && link.GetString() is { } l
                && l.TrimEnd('/').EndsWith("/" + slug, StringComparison.OrdinalIgnoreCase)
                && election.TryGetProperty("LT", out var lt) && lt.ValueKind == JsonValueKind.Number)
            {
                var presence = election.TryGetProperty("presence", out var p) && p.ValueKind == JsonValueKind.Number ? p.GetDouble() : 0;
                double? registered = election.TryGetProperty("initial_count_lp", out var lp) && lp.ValueKind == JsonValueKind.Number ? lp.GetDouble() : null;
                return (lt.GetDouble(), registered, presence);
            }
        }

        return null;
    }
}
