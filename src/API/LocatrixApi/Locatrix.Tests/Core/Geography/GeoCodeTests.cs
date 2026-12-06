using System.Text.Json;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Core.Geography;

/// <summary>ADR-0063: a place's codes as a list of <c>{scheme, value}</c> in its pack's order, looked up by scheme.</summary>
public class GeoCodeTests
{
    private static readonly string[] Schemes = ["local", GeoCodeSchemes.Nuts, GeoCodeSchemes.Lau];

    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    [Fact]
    public void Codes_are_listed_in_the_declared_order_and_only_with_a_value()
    {
        var codes = GeoCodes.Of(Schemes, (GeoCodeSchemes.Lau, "XF_7"), ("local", "7"), (GeoCodeSchemes.Nuts, null));

        Assert.Equal([new GeoCode("local", "7"), new GeoCode(GeoCodeSchemes.Lau, "XF_7")], codes);
        Assert.Equal("XF_7", codes.Code(GeoCodeSchemes.Lau));
        Assert.Null(codes.Code(GeoCodeSchemes.Nuts));
    }

    [Fact]
    public void An_undeclared_or_repeated_scheme_throws()
    {
        Assert.Throws<ArgumentException>(() => GeoCodes.Of(Schemes, ("other", "1")));
        Assert.Throws<ArgumentException>(() => GeoCodes.Of(Schemes, ("local", "1"), ("local", "2")));
    }

    [Fact]
    public void Romania_lists_siruta_first_then_the_shared_schemes()
    {
        var codes = RomanianCodes.Of(siruta: "1017", nuts: "RO121", lau: "RO_1017", countyCode: "1");

        Assert.Equal(["siruta", "nuts", "lau", "county-code"], codes.Select(c => c.Scheme));
        Assert.Equal(
            """[{"scheme":"siruta","value":"1017"},{"scheme":"nuts","value":"RO121"},{"scheme":"lau","value":"RO_1017"},{"scheme":"county-code","value":"1"}]""",
            JsonSerializer.Serialize(codes, Web));
    }

    [Fact]
    public void A_geography_whose_codes_break_the_declared_order_is_refused()
    {
        GeoEntity[] entities =
        [
            new("XF_1", "XF", GeoLevels.Lau, "One", null, [new GeoCode(GeoCodeSchemes.Nuts, "XF1"), new GeoCode("local", "1")]),
            new("XF_2", "XF", GeoLevels.Lau, "Two", null, [new GeoCode("unknown", "2")]),
            new("XF_3", "XF", GeoLevels.Lau, "Three", null, [new GeoCode("local", " ")]),
        ];

        Assert.Equal(3, GeoCodes.Problems(entities, Schemes).Count);
        var error = Assert.Throws<InvalidDataException>(() =>
            new GeographyReference("XF", "test", "test://XF", entities, codeSchemes: Schemes, localCodeScheme: "local"));
        Assert.Contains("XF_1", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void The_matcher_finds_places_by_scheme_and_the_local_code_by_the_packs_scheme()
    {
        var geography = TestGeography.Create();

        Assert.Equal("RO_1017", geography.Matcher.ByLocalCode("1017")?.Id);
        Assert.Equal("RO_1017", geography.MunicipalityOf("1026")?.Id); // a locality of Alba Iulia
        Assert.Equal("1017", geography.LocalCodeOf(geography.Matcher.ById("RO_1017")!));
        Assert.Equal(["RO121"], geography.Matcher.ByCode(GeoCodeSchemes.CountyCode, "1", GeoLevels.Nuts3).Select(e => e.Id));
        Assert.Equal(["RO422"], geography.Matcher.ByCode(GeoCodeSchemes.Nuts, "RO422", GeoLevels.Nuts3).Select(e => e.Id));
        Assert.Empty(geography.Matcher.ByCode(GeoCodeSchemes.Nuts, "RO422", GeoLevels.Lau));
    }

    [Fact]
    public void Without_a_local_scheme_no_place_is_found_by_local_code()
    {
        var entities = TestGeography.Create().Entities;

        var geography = new GeographyReference("RO", "test", "test://", entities);

        Assert.Null(geography.Matcher.ByLocalCode("1017"));
        Assert.Null(geography.LocalCodeOf(entities[^1]));
    }
}
