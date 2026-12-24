using Locatrix.BusinessLogic.Core.Localisation;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Core.Localisation;

/// <summary>The count units' plural forms (<c>Localisation/unit-forms.json</c>, ADR-0029): read, checked, published.</summary>
public class UnitFormTableTests
{
    private static readonly DateTimeOffset BuildTime = new(2026, 12, 11, 10, 0, 0, TimeSpan.Zero);

    private static readonly Lazy<PublishedCatalog> Published = new(() => RepoPaths.Catalog);

    private static TextTranslations Romanian => Assert.Single(TextTranslations.Embedded, t => t.Language == "ro");

    /// <summary>The embedded table fits the published catalog: every entry is a unit in use, every Romanian plural is its translation.</summary>
    [Fact]
    public void The_embedded_table_fits_the_published_catalog()
    {
        var issues = new IssueLog();
        var catalog = UnitFormTable.Embedded.Apply(Published.Value, [Romanian], issues);

        Assert.Empty(issues.Issues.Where(i => i.Severity != "info").Select(i => i.Message));
        Assert.Equal("unit", catalog.UnitForms!["units"]["one"]);
        var ro = catalog.LanguageUnitForms!["ro"];
        Assert.Equal(new Dictionary<string, string> { ["few"] = "unități", ["one"] = "unitate", ["other"] = "de unități" }, ro["units"]);
        Assert.Equal("de lei", ro["lei"]["other"]);
        Assert.Equal(catalog.UnitForms.Keys, ro.Keys);
        Assert.Contains(issues.Issues, i => i.Code == UnitFormTable.CountCode);
        // Romanian inflects a multiplier ("1 milion de lei", "25,3 milioane de lei", "25 de milioane de lei"); English does not.
        Assert.All(Published.Value.Datasets.SelectMany(d => d.Indicators).Select(i => i.Unit).Distinct()
            .Where(u => u.StartsWith("million ", StringComparison.Ordinal) || u.StartsWith("thousand ", StringComparison.Ordinal)), unit =>
        {
            Assert.Equal(unit, catalog.UnitForms[unit]["one"]);
            Assert.Matches("^(milion|mie) ", ro[unit]["one"]);
            Assert.Matches("^(milioane|mii) ", ro[unit]["few"]);
        });
        Assert.Equal(
            new Dictionary<string, string> { ["few"] = "milioane de lei", ["one"] = "milion de lei", ["other"] = "de milioane de lei" }, ro["million lei"]);
        Assert.Equal(
            new Dictionary<string, string> { ["few"] = "mii de persoane", ["one"] = "mie de persoane", ["other"] = "de mii de persoane" }, ro["thousand persons"]);
        // No rate, share or symbol, and never the units the app words itself.
        Assert.All(catalog.UnitForms.Keys, unit =>
        {
            Assert.DoesNotContain(" per ", $" {unit} ", StringComparison.Ordinal);
            Assert.DoesNotContain("%", unit, StringComparison.Ordinal);
            Assert.DoesNotContain(unit, (string[])["km", "ha", "m³", "°C", "%", "persons", "percent"]);
        });
        Assert.All(ro.Values, forms => Assert.Equal("de " + forms["few"], forms["other"]));
    }

    [Fact]
    public void Reports_unknown_units_and_plurals_that_are_not_the_translation_and_leaves_them_out()
    {
        var table = UnitFormTable.Parse("""
            { "units": {
              "units": { "en": { "one": "unit" }, "ro": { "one": "unitate", "few": "unitati", "other": "de unitati" } },
              "beds": { "en": { "one": "bed" }, "ro": { "one": "pat", "few": "paturi", "other": "de paturi" } },
              "ghosts": { "en": { "one": "ghost" }, "ro": { "one": "fantomă", "few": "fantome", "other": "de fantome" } } } }
            """, "test.json");
        var issues = new IssueLog();

        var catalog = table.Apply(Catalog("units", "beds", "km", "persons"), [Translations(("units", "unități"), ("beds", "paturi"))], issues);

        Assert.Contains("ghosts", Assert.Single(issues.Issues, i => i.Code == UnitFormTable.UnknownCode).Message, StringComparison.Ordinal);
        var mismatch = Assert.Single(issues.Issues, i => i.Code == UnitFormTable.MismatchCode);
        Assert.Contains("\"unitati\"", mismatch.Message, StringComparison.Ordinal);
        Assert.Equal(["beds", "units"], catalog.UnitForms!.Keys);
        Assert.Equal(["beds"], catalog.LanguageUnitForms!["ro"].Keys);
        Assert.Contains("2 of 3 units", Assert.Single(issues.Issues, i => i.Code == UnitFormTable.CountCode).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Leaves_out_units_shown_with_one_text_but_given_different_forms()
    {
        var table = UnitFormTable.Parse("""
            { "units": {
              "stations": { "en": { "one": "station" }, "ro": { "one": "stație", "few": "stații", "other": "de stații" } },
              "stops": { "en": { "one": "stop" }, "ro": { "one": "oprire", "few": "stații", "other": "de stații" } } } }
            """, "test.json");
        var issues = new IssueLog();

        var catalog = table.Apply(Catalog("stations", "stops"), [Translations(("stations", "stații"), ("stops", "stații"))], issues);

        Assert.Single(issues.Issues, i => i.Code == UnitFormTable.AmbiguousCode);
        Assert.Null(catalog.LanguageUnitForms);
        Assert.Equal(2, catalog.UnitForms!.Count);
    }

    [Fact]
    public void Publishes_nothing_without_forms()
    {
        var catalog = UnitFormTable.Parse("""{ "units": {} }""", "test.json").Apply(Catalog("units"), [Translations()], new IssueLog());

        Assert.Null(catalog.UnitForms);
        Assert.Null(catalog.LanguageUnitForms);
    }

    [Theory]
    [InlineData("""{ "units": { "units": { "ro": { "one": "unitate", "few": "unități", "other": "de unități" } } } }""", "no English")]
    [InlineData("""{ "units": { "units": { "en": { "one": "unit", "other": "units" } } } }""", "must give the forms one")]
    [InlineData("""{ "units": { "units": { "en": { "one": "unit" }, "ro": { "one": "unitate", "few": "unități" } } } }""", "must give the forms one, few, other")]
    [InlineData("""{ "units": { "units": { "en": { "one": "unit" }, "de": { "one": "Einheit" } } } }""", "without plural rules")]
    [InlineData("""{ "units": { "units": { "en": { "one": " " } } } }""", "empty")]
    [InlineData("""{ "units": { "persons": { "en": { "one": "person" } } } }""", "worded by the web app")]
    public void Refuses_a_table_it_cannot_trust(string json, string message)
    {
        var ex = Assert.Throws<InvalidDataException>(() => UnitFormTable.Parse(json, "test.json"));
        Assert.Contains(message, ex.Message, StringComparison.Ordinal);
    }

    private static TextTranslations Translations(params (string English, string Romanian)[] texts) =>
        TextTranslations.Load("ro", [("test.json",
            System.Text.Json.JsonSerializer.Serialize(new { language = "ro", origin = "locatrix", texts = texts.ToDictionary(t => t.English, t => t.Romanian) }))]);

    private static PublishedCatalog Catalog(params string[] units)
    {
        var indicators = units.Select((u, i) => new IndicatorDefinition($"i{i}", $"Indicator {i}", "", u, "sum", 0, [])).ToList();
        var dataset = new DatasetInfo("d", "D", "", "demographics", [], [], "XX", [], "annual", "", [], indicators, 1, 1,
            DatasetStatus.Published, "20261211-aaaaaaaa", "datasets/d/observations.json", new Provenance([], BuildTime, null, "test", []));
        return new PublishedCatalog(PublishedCatalog.CurrentSchemaVersion, BuildTime, [], [], [dataset]);
    }
}
