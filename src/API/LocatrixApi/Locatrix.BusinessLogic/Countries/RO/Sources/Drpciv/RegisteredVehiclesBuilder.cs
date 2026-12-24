using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Drpciv;

/// <summary>Vehicles of one county in one DRPCIV file, added up over categories, makes and models.</summary>
public sealed class VehicleTally
{
    public long Vehicles { get; set; }

    public long PassengerCars { get; set; }

    public long ElectricCars { get; set; }

    public long HybridCars { get; set; }
}

/// <summary>One DRPCIV fleet file read into county tallies. <paramref name="HasFuel"/>: the file has the fuel column.</summary>
public sealed record VehicleRegisterFile(bool HasFuel, IReadOnlyDictionary<string, VehicleTally> ByCounty, IReadOnlySet<string> HybridCodes, int Rows);

/// <summary>
/// Registered vehicles by county from DRPCIV's yearly fleet files ("parc auto la 31.12.YYYY") on data.gov.ro. Each year has a
/// file of vehicles per county, national category, EU category, make and model, and a second file that adds the fuel.
/// Only county totals are published (all vehicles, passenger cars, electric and hybrid passenger cars); make and model
/// rows are only added up. Verified layouts (2015–2025): ',' or ';' separated, quoted or not, UTF-8 with BOM or Latin-1
/// (2024–2025, in make and model names only), a blank-named row-number column from 2024, county names without
/// diacritics and with pre-1993 spellings ("DIMBOVITA", "VILCEA"). Years 2012–2014 have no fuel file and older headers:
/// JUDET, CATEGORIE_NATIONALA, …, TOTAL (2012, 2013) and VALUE_NAME (the county), RAR_CATEGORY, …, COUNT(*) (2014); their
/// resources are named "parc_auto_YYYY.csv" and dated only in the description ("parcul auto la 31.12.YYYY").
/// </summary>
public sealed partial class RegisteredVehiclesBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string Package = "parc-auto-romania";

    /// <summary>DRPCIV's national category for passenger cars.</summary>
    public const string PassengerCarCategory = "AUTOTURISM";

    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Country];

    public static readonly IndicatorDefinition Vehicles = new(
        "vehicles_total", "Registered vehicles",
        "Vehicles registered on 31 December, all categories: cars, vans, lorries, buses, motorcycles, tractors, trailers and semi-trailers.",
        "vehicles", Aggregation.Sum, 0, Derived);

    public static readonly IndicatorDefinition PassengerCars = new(
        "passenger_cars", "Registered passenger cars",
        "Passenger cars (national category \"AUTOTURISM\") registered on 31 December.",
        "vehicles", Aggregation.Sum, 0, Derived);

    public static readonly IndicatorDefinition ElectricCars = new(
        "electric_cars", "Registered electric passenger cars",
        "Passenger cars registered on 31 December whose fuel is \"ELECTRIC\" in DRPCIV's fuel file (battery electric).",
        "vehicles", Aggregation.Sum, 0, Derived);

    public static readonly IndicatorDefinition HybridCars = new(
        "hybrid_cars", "Registered hybrid passenger cars",
        "Passenger cars registered on 31 December whose fuel is one of DRPCIV's \"HIBRID 01\"–\"HIBRID 06\" codes. The source does not say what each code stands for (for example plug-in or not), so they are counted together.",
        "vehicles", Aggregation.Sum, 0, Derived);

    public string DatasetId => "ro-registered-vehicles";

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Vehicles, PassengerCars, ElectricCars, HybridCars];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(Package, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanOglRou10);

        var files = SelectFiles(package.Resources, context.Issues);
        if (files.Count == 0)
        {
            throw new InvalidDataException($"No yearly fleet CSV with a 31.12.YYYY date found in {Package}.");
        }

        var observations = new List<Observation>();
        var urls = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        var hybridCodes = new SortedSet<string>(StringComparer.Ordinal);
        var withoutFuel = new List<string>();

        foreach (var (period, pair) in files)
        {
            if (pair.Total is null)
            {
                context.Issues.Warning(IssueCodes.SourceMissingResource, "No fleet file without fuel for this year; the year is left out.", period);
                continue;
            }

            var totals = await ReadAsync(context, pair.Total.Url, period, urls, ct);
            retrievedAt = Max(retrievedAt, totals.RetrievedAt);
            VehicleRegisterFile? fuel = null;
            if (pair.Fuel is not null)
            {
                var read = await ReadAsync(context, pair.Fuel.Url, period, urls, ct);
                retrievedAt = Max(retrievedAt, read.RetrievedAt);
                fuel = read.File;
                hybridCodes.UnionWith(fuel.HybridCodes);
            }
            else
            {
                withoutFuel.Add(period);
            }

            observations.AddRange(Observations(totals.File, fuel, period, context));
        }

        if (withoutFuel.Count > 0)
        {
            context.Issues.Info(IssueCodes.SourceMissingResource, $"No fuel file for {string.Join(", ", withoutFuel)}: no electric or hybrid counts for those years.");
        }

        var draft = new DatasetDraft(
            DatasetId,
            "Registered vehicles by county",
            "Vehicles registered on 31 December of each year by county, from the national fleet register kept by DRPCIV: all vehicles, passenger cars, and electric and hybrid passenger cars. The national value is the sum of the counties.",
            Categories.Transport, ["vehicles", "cars", "electric cars", "transport", "county"],
            [SourceRegistry.DrpcivVehicles.Id], TemporalResolution.Annual, "Yearly (fleet on 31 December, published by 31 March)",
            DraftIndicators,
            urls, retrievedAt, package.MetadataModified,
            [
                "Vehicles are counted in the county of registration given by DRPCIV (column JUDET), which need not be where they are driven.",
                "Passenger cars are DRPCIV's national category \"AUTOTURISM\" (EU categories M1, M1G and a few others); vans, mixed-use vehicles (\"AUTOMOBIL MIXT\") and motorcycles are not included.",
                $"Electric and hybrid cars come from DRPCIV's second yearly file, which adds the fuel; trailers have no fuel and are not in it. Hybrid fuel codes counted: {(hybridCodes.Count == 0 ? "none" : string.Join(", ", hybridCodes))}.",
                "The source lists vehicles by make and model; Clar publishes only the county totals.",
                "Years 2012–2014: the CSV resources are named \"parc_auto_YYYY.csv\" and dated only in their description (\"Situatia cuprinde parcul auto la 31.12.YYYY\"); the date is taken from the description and must match the year in the name. Those years have no fuel file, so no electric or hybrid counts.",
                "The Excel copies of the yearly fleet (2012–2023) are not read here; they feed the passenger cars by age dataset (“Passenger cars by age and fuel, by county”).",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    private static async Task<(VehicleRegisterFile File, DateTimeOffset RetrievedAt)> ReadAsync(BuildContext context, string url, string period, List<string> urls, CancellationToken ct)
    {
        var raw = await context.Raw.GetAsync(SourceRegistry.DrpcivVehicles.Id, url, ct);
        urls.Add(url);
        var file = ReadFile(Decode(raw.ReadAllBytes()), period, context.Issues);
        context.RowsRead += file.Rows;
        return (file, raw.RetrievedAt);
    }

    private static DateTimeOffset Max(DateTimeOffset a, DateTimeOffset b) => a > b ? a : b;

    /// <summary>
    /// The fleet file and the fuel file of each year, oldest first. The year is the "31.12.YYYY" in the resource name or,
    /// for the 2012–2014 files ("parc_auto_YYYY.csv"), in the description, when the name carries the same year.
    /// </summary>
    public static SortedDictionary<string, (CkanResource? Total, CkanResource? Fuel)> SelectFiles(IReadOnlyList<CkanResource> resources, IssueLog issues)
    {
        var years = new SortedDictionary<string, (CkanResource? Total, CkanResource? Fuel)>(StringComparer.Ordinal);
        var skipped = new List<string>();
        foreach (var resource in resources)
        {
            var isCsv = (resource.Format ?? "").Contains("CSV", StringComparison.OrdinalIgnoreCase) ||
                        resource.Url.EndsWith(".csv", StringComparison.OrdinalIgnoreCase);
            var period = isCsv ? PeriodOf(resource, issues) : null;
            if (period is null)
            {
                skipped.Add(resource.Name ?? resource.Url);
                continue;
            }

            var fuel = NameNormalizer.Key(resource.Name).Contains("COMBUSTIBIL", StringComparison.Ordinal);
            var current = years.GetValueOrDefault(period);
            if ((fuel ? current.Fuel : current.Total) is not null)
            {
                issues.Warning(IssueCodes.DuplicateObservation, $"More than one {(fuel ? "fuel" : "fleet")} file for {period}; '{resource.Name}' skipped.", period);
                continue;
            }

            years[period] = fuel ? (current.Total, resource) : (resource, current.Fuel);
        }

        if (skipped.Count > 0)
        {
            issues.Info("source.resource_skipped", $"{skipped.Count} resources of {Package} are not yearly CSV files dated 31.12.YYYY (Excel copies, read by ro-passenger-cars-by-age); not read here: {string.Join("; ", skipped)}");
        }

        return years;
    }

    /// <summary>
    /// "31.12.YYYY" in the name; else "parcul auto la 31.12.YYYY" in the description of a resource whose name carries the
    /// same year (the 2012–2014 files, "parc_auto_YYYY.csv"); else null. Public for tests.
    /// </summary>
    public static string? PeriodOf(CkanResource resource, IssueLog issues)
    {
        var name = resource.Name ?? "";
        if (YearEndRegex().Match(name) is { Success: true } inName)
        {
            return inName.Groups["year"].Value;
        }

        if (DescriptionDateRegex().Match(resource.Description ?? "") is not { Success: true } inDescription)
        {
            return null;
        }

        var year = inDescription.Groups["year"].Value;
        if (!name.Contains(year, StringComparison.Ordinal))
        {
            issues.Warning(IssueCodes.SourceSchemaChanged, $"'{name}' is described as the fleet on 31.12.{year} but its name has another year; not read.", year);
            return null;
        }

        issues.Info("source.period_from_description", $"'{name}': date 31.12.{year} taken from the resource description (\"{inDescription.Value}\").", year);
        return year;
    }

    /// <summary>Reads one fleet file (with or without the fuel column) into tallies per county name as written. Public for tests.</summary>
    public static VehicleRegisterFile ReadFile(string content, string period, IssueLog issues)
    {
        content = content.TrimStart('\uFEFF');
        var firstLine = content[..Math.Max(0, content.IndexOf('\n', StringComparison.Ordinal))];
        var delimiter = firstLine.Count(c => c == ';') >= firstLine.Count(c => c == ',') ? ';' : ',';
        var rows = CsvReader.Parse(content, delimiter);
        if (rows.Count == 0)
        {
            throw new InvalidDataException($"Empty fleet file for {period}.");
        }

        var header = rows[0].Select(h => h.Trim()).ToArray();
        int Column(params string[] names) => names.Select(n => Array.IndexOf(header, n)).FirstOrDefault(i => i >= 0, -1);

        // 2014's file names the county column VALUE_NAME (the fuel column's name from 2015) and has no fuel.
        var (county, category, total, fuel) = (Column("JUDET"), Column("CATEGORIE_NATIONALA", "RAR_CATEGORY"), Column("TOTAL_VEHICULE", "TOTAL", "COUNT(*)"), Column("VALUE_NAME"));
        if (county < 0 && Column("RAR_CATEGORY") >= 0)
        {
            (county, fuel) = (fuel, -1);
        }

        if (county < 0 || category < 0 || total < 0)
        {
            throw new InvalidDataException($"Fleet file for {period}: county, category or total column not found (JUDET, CATEGORIE_NATIONALA, TOTAL_VEHICULE or their 2012–2014 names). Header: {string.Join(" | ", header)}");
        }

        var byCounty = new Dictionary<string, VehicleTally>(StringComparer.Ordinal);
        var hybridCodes = new SortedSet<string>(StringComparer.Ordinal);
        var read = 0;
        var invalid = 0;
        foreach (var row in rows.Skip(1))
        {
            if (row.All(string.IsNullOrWhiteSpace))
            {
                continue;
            }

            read++;
            if (row.Length != header.Length || !long.TryParse(row[total].Trim(), NumberStyles.None, CultureInfo.InvariantCulture, out var count))
            {
                invalid++;
                if (invalid <= 5)
                {
                    issues.Warning(IssueCodes.ValueInvalid, $"Row not read ({row.Length} fields, expected {header.Length}): {string.Join(delimiter, row)}", period);
                }

                continue;
            }

            var name = row[county].Trim();
            if (!byCounty.TryGetValue(name, out var tally))
            {
                byCounty[name] = tally = new VehicleTally();
            }

            tally.Vehicles += count;
            if (row[category].Trim() != PassengerCarCategory)
            {
                continue;
            }

            tally.PassengerCars += count;
            if (fuel < 0)
            {
                continue;
            }

            var fuelName = row[fuel].Trim();
            if (fuelName == "ELECTRIC")
            {
                tally.ElectricCars += count;
            }
            else if (fuelName.StartsWith("HIBRID", StringComparison.Ordinal))
            {
                tally.HybridCars += count;
                hybridCodes.Add(fuelName);
            }
        }

        if (invalid > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid, $"{invalid} of {read} rows could not be read and are not counted.", period);
        }

        return new VehicleRegisterFile(fuel >= 0, byCounty, hybridCodes, read);
    }

    /// <summary>
    /// County observations from a year's fleet file (all vehicles, passenger cars) and fuel file (electric, hybrid), and the
    /// national sums. Rows whose county does not match are reported and left out of the national sum as well.
    /// </summary>
    public static List<Observation> Observations(VehicleRegisterFile totals, VehicleRegisterFile? fuel, string period, BuildContext context)
    {
        var result = new List<Observation>();
        var countyCount = context.Geography.Matcher.Entities.Count(e => e.Level == GeoLevels.Nuts3);
        var fuelByCounty = new Dictionary<string, VehicleTally>(StringComparer.Ordinal);
        foreach (var (name, tally) in fuel?.ByCounty ?? new Dictionary<string, VehicleTally>())
        {
            // Same names as the fleet file, whose matches are reported below.
            if (context.Geography.Matcher.MatchName(GeoLevels.Nuts3, name).Entity is { } county)
            {
                fuelByCounty[county.Id] = tally;
            }
            else
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"{tally.PassengerCars:N0} passenger cars in the fuel file under '{name}' are not counted.", period);
            }
        }

        var matched = new HashSet<string>(StringComparer.Ordinal);
        var carMismatches = new List<string>();
        foreach (var (name, tally) in totals.ByCounty.OrderBy(kv => kv.Key, StringComparer.Ordinal))
        {
            if (CountySeries.MatchCounty(context, name, period) is not { } id)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"{tally.Vehicles:N0} vehicles under '{name}' are not in any county and not counted.", period);
                continue;
            }

            if (!matched.Add(id))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"Two county names resolve to {id}; '{name}' left out.", period);
                continue;
            }

            result.Add(new Observation(Vehicles.Id, id, period, tally.Vehicles));
            result.Add(new Observation(PassengerCars.Id, id, period, tally.PassengerCars));
            if (fuelByCounty.TryGetValue(id, out var withFuel))
            {
                result.Add(new Observation(ElectricCars.Id, id, period, withFuel.ElectricCars));
                result.Add(new Observation(HybridCars.Id, id, period, withFuel.HybridCars));
                if (withFuel.PassengerCars != tally.PassengerCars)
                {
                    carMismatches.Add($"{id}: {tally.PassengerCars:N0} vs {withFuel.PassengerCars:N0}");
                }
            }
            else if (fuel is not null)
            {
                context.Issues.Warning(IssueCodes.SourceMissingResource, $"{id} is not in the fuel file; no electric or hybrid count.", period);
            }
        }

        if (carMismatches.Count > 0)
        {
            context.Issues.Info(IssueCodes.ValueOutOfRange, $"Passenger cars differ between the fleet file and the fuel file (fleet file published): {string.Join("; ", carMismatches)}", period);
        }

        if (matched.Count < countyCount)
        {
            context.Issues.Warning(IssueCodes.SourceMissingResource, $"Only {matched.Count} of {countyCount} counties are in the file; no national total for this year.", period);
            return result;
        }

        var country = context.Geography.CountryCode;
        foreach (var indicator in new[] { Vehicles, PassengerCars, ElectricCars, HybridCars })
        {
            var values = result.Where(o => o.IndicatorId == indicator.Id).ToList();
            if (values.Count == countyCount)
            {
                result.Add(new Observation(indicator.Id, country, period, values.Sum(o => o.Value)));
            }
        }

        return result;
    }

    /// <summary>UTF-8 (with or without BOM) up to 2023; Latin-1 bytes in some make and model names in 2024–2025.</summary>
    public static string Decode(byte[] bytes)
    {
        try
        {
            return new UTF8Encoding(false, throwOnInvalidBytes: true).GetString(bytes).TrimStart('﻿');
        }
        catch (DecoderFallbackException)
        {
            return Encoding.Latin1.GetString(bytes);
        }
    }

    [GeneratedRegex(@"31\.12\.(?<year>(19|20)\d{2})")]
    private static partial Regex YearEndRegex();

    [GeneratedRegex(@"parcul auto la 31\.12\.(?<year>(19|20)\d{2})", RegexOptions.IgnoreCase)]
    private static partial Regex DescriptionDateRegex();
}
