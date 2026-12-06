using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Localisation;
namespace Locatrix.Tests.Core.Localisation;

public partial class TextTranslationsTests
{
    private static TextTranslations Romanian(params string[] files) =>
        TextTranslations.Load("ro", files.Select((json, i) => ($"test{i}.json", json)));

    private const string Ours = """
        {
          "language": "ro", "origin": "locatrix", "about": "test",
          "number": { "group": ".", "decimal": "," },
          "countLink": { "text": " de", "from": 20 },
          "texts": { "Counties": "Județe", "Population": "Populație", "INS": "INS", "births": "nașteri" },
          "patterns": {
            "Every flood polygon ({count:n}) is intersected.": "Fiecare poligon ({count:n}) este intersectat.",
            "{count:nd} source files in total.": "{count:nd} fișiere sursă în total.",
            "Computed by Locatrix from: {inputs:ls}.": "Calculat de Locatrix din: {inputs:ls}.",
            "Eurostat dataset {code}: {name:t}": "Setul de date Eurostat {code}: {name:t}"
          }
        }
        """;

    private const string Theirs = """
        { "language": "ro", "origin": "source", "from": "INS TEMPO", "about": "test",
          "texts": { "Romania": "România" } }
        """;

    [Fact]
    public void Translates_exact_texts_and_says_whose_words_they_are()
    {
        var ro = Romanian(Ours, Theirs);
        Assert.Equal("Județe", ro.Translate("Counties"));
        Assert.Equal(TextOrigin.Locatrix, ro.OriginOf("Counties"));
        Assert.Equal("România", ro.Translate("Romania"));
        Assert.Equal(TextOrigin.Source, ro.OriginOf("Romania"));
        Assert.Null(ro.Translate("Unknown text"));
    }

    [Fact]
    public void A_text_without_letters_reads_the_same_in_every_language()
    {
        var ro = Romanian(Ours);
        Assert.Equal("48.02", ro.Translate("48.02"));
        Assert.Equal("2006–2014, 2024", ro.Translate("2006–2014, 2024"));
    }

    [Fact]
    public void Writes_numbers_with_the_languages_separators_without_changing_a_digit()
    {
        var ro = Romanian(Ours);
        Assert.Equal("Fiecare poligon (1.781.061) este intersectat.", ro.Translate("Every flood polygon (1,781,061) is intersected."));
        Assert.Equal("Fiecare poligon (99,78) este intersectat.", ro.Translate("Every flood polygon (99.78) is intersected."));
    }

    [Theory]
    [InlineData("5", "5 fișiere sursă în total.")]
    [InlineData("19", "19 fișiere sursă în total.")]
    [InlineData("20", "20 de fișiere sursă în total.")]
    [InlineData("100", "100 de fișiere sursă în total.")]
    [InlineData("101", "101 fișiere sursă în total.")]
    [InlineData("1,127", "1.127 de fișiere sursă în total.")]
    public void Puts_de_between_a_count_of_twenty_or_more_and_its_noun(string count, string expected) =>
        Assert.Equal(expected, Romanian(Ours).Translate($"{count} source files in total."));

    [Fact]
    public void Translates_every_item_of_a_list_and_nothing_when_one_item_is_unknown()
    {
        var ro = Romanian(Ours);
        Assert.Equal("Calculat de Locatrix din: Populație; Județe.", ro.Translate("Computed by Locatrix from: Population; Counties."));
        Assert.Null(ro.Translate("Computed by Locatrix from: Population; Unknown."));
        Assert.Equal("Setul de date Eurostat demo_r: nașteri", ro.Translate("Eurostat dataset demo_r: births"));
        Assert.Null(ro.Translate("Eurostat dataset demo_r: deaths"));
    }

    [Theory]
    [InlineData("""{ "language": "en", "origin": "locatrix", "texts": { "A": "B" } }""", "is for 'en'")]
    [InlineData("""{ "language": "ro", "origin": "guess", "texts": { "A": "B" } }""", "origin 'guess'")]
    [InlineData("""{ "language": "ro", "origin": "source", "texts": { "A": "B" } }""", "which ('from')")]
    [InlineData("""{ "language": "ro", "origin": "locatrix", "texts": { "A": " " } }""", "empty translation")]
    [InlineData("""{ "language": "ro", "origin": "source", "from": "x", "patterns": { "A {x}": "B {x}" } }""", "patterns are Locatrix's")]
    [InlineData("""{ "language": "ro", "origin": "locatrix", "patterns": { "A {x}": "B {y}" } }""", "same placeholders")]
    [InlineData("""{ "language": "ro", "origin": "locatrix", "patterns": { "A {x:n}": "B {x:nd}" } }""", "same placeholders")]
    [InlineData("""{ "language": "ro", "origin": "locatrix", "patterns": { "{x}": "{x}" } }""", "fixed text")]
    public void Rejects_a_configuration_that_would_have_to_be_guessed(string json, string reason)
    {
        var error = Assert.Throws<InvalidDataException>(() => Romanian(json));
        Assert.Contains(reason, error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Rejects_an_english_text_translated_twice()
    {
        var error = Assert.Throws<InvalidDataException>(() => Romanian(Ours, """
            { "language": "ro", "origin": "locatrix", "texts": { "Counties": "Județele" } }
            """));
        Assert.Contains("translated twice (differently)", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void The_configured_romanian_loads()
    {
        var ro = Assert.Single(TextTranslations.Embedded, t => t.Language == "ro");
        Assert.True(ro.CountByOrigin[TextOrigin.Locatrix] > 1000);
        Assert.True(ro.CountByOrigin[TextOrigin.Source] > 0);
        Assert.Equal("Județ", ro.Translate("County"));
    }

    /// <summary>
    /// Locatrix's own Romanian is formal and typographically right: ș and ț with a comma below (never the cedilla ş, ţ)
    /// and „…” quotes. Text quoted from a source inside „…” stays exactly as published, cedillas included.
    /// </summary>
    [Fact]
    public void Our_romanian_uses_comma_below_letters_and_romanian_quotes()
    {
        var ro = Assert.Single(TextTranslations.Embedded, t => t.Language == "ro");
        var ours = ro.Exact.Where(e => e.Value.Origin == TextOrigin.Locatrix).Select(e => (e.Key, e.Value.Text))
            .Concat(ro.Patterns);
        var problems = new List<string>();
        foreach (var (english, romanian) in ours)
        {
            var unquoted = Quoted().Replace(romanian, "");
            if (unquoted.IndexOfAny(['ş', 'ţ', 'Ş', 'Ţ']) >= 0 || unquoted.Contains('"', StringComparison.Ordinal))
            {
                problems.Add(english);
            }
        }

        Assert.Empty(problems);
    }

    [GeneratedRegex("„[^”]*”")]
    private static partial Regex Quoted();
}
