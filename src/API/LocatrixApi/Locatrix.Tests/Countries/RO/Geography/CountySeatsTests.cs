using System.Text;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Countries.RO.Geography;

namespace Locatrix.Tests.Countries.RO.Geography;

/// <summary>County seats from the types of real SIRUTA 2026-S1 rows: Alba, Ilfov (no seat in the register) and Bucharest.</summary>
public sealed class CountySeatsTests
{
    private const string AlbaIulia = "1017;MUNICIPIUL ALBA IULIA;0;1;10;1;2;1;7;1;RO121;RO_1017";
    private const string Aiud = "1213;MUNICIPIUL AIUD;0;1;10;4;2;1;7;1;RO121;RO_1213";
    private const string Buftea = "100576;ORAŞ BUFTEA;0;23;234;2;2;1;8;25;RO322;RO_100576";

    private static CountySeats Seats(int expected = 1, params string[] uats)
    {
        string[] rows =
        [
            "SIRUTA;DENLOC;CODP;JUD;SIRSUP;TIP;NIV;MED;REGIUNE;FSJ;NUTS;LAU",
            "10;JUDEŢUL ALBA;0;1;1;40;1;0;7;1;RO121;",
            "234;JUDEŢUL ILFOV;0;23;1;40;1;0;8;25;RO322;",
            "403;MUNICIPIUL BUCUREŞTI;0;40;1;40;1;0;8;42;RO321;",
            "179132;MUNICIPIUL BUCUREŞTI;0;40;403;9;2;1;8;42;RO321;RO_179132",
            "1026;ALBA IULIA;510005;1;1017;9;3;1;7;1;RO121;", // type 9 at the localities' level is another thing: the seat of a municipality
            .. uats,
        ];
        var records = SirutaRegister.Parse(Encoding.UTF8.GetBytes(string.Join("\r\n", rows)));
        var geography = new GeographyReference("RO", "TEST", "test://siruta", SirutaRegister.ToEntities(records));
        return CountySeats.FromSiruta(records, geography, expected);
    }

    [Fact]
    public void Reads_the_capital_the_seats_and_the_counties_without_one()
    {
        var seats = Seats(1, AlbaIulia, Aiud, Buftea);

        Assert.Equal("RO_179132", seats.Capital);
        Assert.Equal(new Dictionary<string, string> { ["RO121"] = "RO_1017" }, seats.ByCounty);
        Assert.Equal(["RO322"], seats.WithoutSeat);
    }

    [Fact]
    public void A_town_can_be_a_seat_too() =>
        Assert.Equal("RO_100576", Seats(2, AlbaIulia, Buftea.Replace(";2;2;1;", ";5;2;1;", StringComparison.Ordinal)).ByCounty["RO322"]);

    [Fact]
    public void Two_seats_in_a_county_another_number_of_seats_or_a_second_capital_stop_the_build()
    {
        var two = Assert.Throws<InvalidDataException>(() => Seats(1, AlbaIulia, Aiud.Replace(";4;2;1;", ";1;2;1;", StringComparison.Ordinal)));
        Assert.Contains("RO121", two.Message, StringComparison.Ordinal);
        Assert.Throws<InvalidDataException>(() => Seats(2, AlbaIulia, Buftea));
        Assert.Throws<InvalidDataException>(() => Seats(1, AlbaIulia, Buftea.Replace(";2;2;1;", ";9;2;1;", StringComparison.Ordinal)));
    }
}
