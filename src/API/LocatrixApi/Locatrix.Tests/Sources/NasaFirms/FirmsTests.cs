using System.Text;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Sources.NasaFirms;
namespace Locatrix.Tests.Sources.NasaFirms;

/// <summary>NASA FIRMS yearly country files (ADR-0045): real lines of viirs-snpp_2025_Romania.csv and modis_2025_Romania.csv.</summary>
public class FirmsTests
{
    private const string Viirs = """
        latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight,type
        45.12477,25.42056,295.3,0.53,0.67,2025-01-01,0126,N,VIIRS,n,2,271.58,0.51,N,2
        44.4062,26.0918,331.42,0.39,0.36,2025-03-14,1105,N,VIIRS,n,2,290.12,3.07,D,0
        46.0035,23.5687,302.5,0.41,0.37,2025-03-20,1031,N,VIIRS,l,2,284.66,1.21,D,0
        44.1052,27.3201,340.9,0.45,0.39,2025-07-02,1048,N,VIIRS,h,2,301.33,12.4,D,0
        44.1052,bad,340.9,0.45,0.39,2025-07-02,1048,N,VIIRS,h,2,301.33,12.4,D,0
        """;

    private const string Modis = """
        latitude,longitude,brightness,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_t31,frp,daynight,type
        45.2255,29.5737,304,1.2,1.1,2025-01-02,1849,Terra,MODIS,58,61.03,276.5,12.5,N,0
        45.2138,29.5627,313.1,1.2,1.1,2025-01-02,1849,Terra,MODIS,86,61.03,276.2,19.9,N,0
        45.2138,29.5627,313.1,1.2,1.1,2025-01-03,1849,Aqua,MODIS,29,61.03,276.2,19.9,D,0
        """;

    [Fact]
    public void Viirs_keeps_vegetation_fires_of_nominal_and_high_confidence()
    {
        var (kept, summary) = FirmsDetections.Parse(Encoding.UTF8.GetBytes(Viirs.Replace("\r", "", StringComparison.Ordinal)), FirmsDetections.Viirs);
        Assert.Equal([2, 4], kept.Select(d => d.Row));
        Assert.Equal(new FirmsDetection(2, "VIIRS", 44.4062, 26.0918, new DateOnly(2025, 3, 14), "nominal", 3.1, "day"), kept[0]);
        Assert.Equal("high", kept[1].Confidence);
        Assert.Equal(new FirmsFileSummary(5, OtherType: 1, LowConfidence: 1, Unreadable: 1), summary);
    }

    [Fact]
    public void Modis_confidence_below_30_is_low_and_80_and_above_high()
    {
        var (kept, summary) = FirmsDetections.Parse(Encoding.UTF8.GetBytes(Modis), FirmsDetections.Modis);
        Assert.Equal(["nominal", "high"], kept.Select(d => d.Confidence));
        Assert.Equal("night", kept[0].Daynight);
        Assert.Equal(12.5, kept[0].Frp);
        Assert.Equal(1, summary.LowConfidence);
        Assert.Equal("low", FirmsDetections.ConfidenceClass("0", FirmsDetections.Modis));
        Assert.Equal("nominal", FirmsDetections.ConfidenceClass("30", FirmsDetections.Modis));
        Assert.Equal("high", FirmsDetections.ConfidenceClass("80", FirmsDetections.Modis));
        Assert.Null(FirmsDetections.ConfidenceClass("101", FirmsDetections.Modis));
        Assert.Null(FirmsDetections.ConfidenceClass("x", FirmsDetections.Viirs));
    }

    [Fact]
    public void A_detection_with_a_nan_or_infinite_coordinate_is_unreadable_not_a_point()
    {
        const string Rows = """
            latitude,longitude,brightness,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_t31,frp,daynight,type
            NaN,29.5737,304,1.2,1.1,2025-01-02,1849,Terra,MODIS,58,61.03,276.5,12.5,N,0
            45.2138,Infinity,313.1,1.2,1.1,2025-01-02,1849,Terra,MODIS,86,61.03,276.2,19.9,N,0
            45.2138,29.5627,313.1,1.2,1.1,2025-01-03,1849,Aqua,MODIS,86,61.03,276.2,nan,D,0
            """;

        var (kept, summary) = FirmsDetections.Parse(Encoding.UTF8.GetBytes(Rows.Replace("\r", "", StringComparison.Ordinal)), FirmsDetections.Modis);

        // Only the last row is a point; its "nan" fire power is no value, not NaN.
        Assert.Equal([3], kept.Select(d => d.Row));
        Assert.Null(kept[0].Frp);
        Assert.Equal(2, summary.Unreadable);
    }

    [Fact]
    public void A_file_without_the_columns_read_is_refused()
    {
        var ex = Assert.Throws<InvalidDataException>(() => FirmsDetections.Parse("latitude,longitude\n1,2\n"u8.ToArray(), FirmsDetections.Viirs));
        Assert.Contains("acq_date", ex.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void The_yearly_file_urls_follow_firms_country_paths()
    {
        var country = new RomaniaPack(null!, null!, null!).FirmsCountryName!;
        Assert.Equal("https://firms.modaps.eosdis.nasa.gov/data/country/viirs-snpp/2023/viirs-snpp_2023_Romania.csv", FirmsOverlayBuilder.FileUrl(country, FirmsDetections.Viirs, 2023));
        Assert.Equal("https://firms.modaps.eosdis.nasa.gov/data/country/modis/2001/modis_2001_Romania.csv", FirmsOverlayBuilder.FileUrl(country, FirmsDetections.Modis, 2001));
        Assert.Contains(FirmsOverlayBuilder.Properties, p => p.Id == "uat");
    }
}
