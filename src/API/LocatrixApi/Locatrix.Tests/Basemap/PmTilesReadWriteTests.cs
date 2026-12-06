using Locatrix.BusinessLogic.Basemap;
using Locatrix.BusinessLogic.Core.Tiles;

namespace Locatrix.Tests.Basemap;

public class PmTilesReadWriteTests
{
    [Fact]
    public void Reads_back_the_header_and_directories_it_writes()
    {
        var header = new PmTilesHeader(127, 10, 137, 20, 157, 0, 157, 1000, 7, 3, 2, true, 2, 2, 1, 0, 15, 20.2, 43.6, 29.8, 48.3, 5, 25, 45.95);
        Assert.Equal(header, PmTilesReader.ReadHeader(PmTilesWriter.EncodeHeader(header)));

        PmTilesEntry[] entries = [new(0, 0, 10, 1), new(5, 10, 20, 3), new(9, 0, 10, 1), new(40, 30, 5, 0)];
        Assert.Equal(entries, PmTilesReader.DecodeDirectory(PmTilesWriter.EncodeDirectory(entries)));
        Assert.Throws<InvalidDataException>(() => PmTilesReader.ReadHeader(new byte[127]));
    }

    [Fact]
    public void Picks_the_latest_build_of_the_supported_tiles_version()
    {
        ProtomapsBuild Build(string key, string version, int day) => new(key, version, 1, new DateTimeOffset(2026, 12, day, 9, 0, 0, TimeSpan.Zero), null);
        List<ProtomapsBuild> builds = [Build("20261130.pmtiles", "4.15.2", 1), Build("20261202.pmtiles", "4.15.2", 2), Build("20261203.pmtiles", "5.0.0", 3)];

        Assert.Equal("20261202.pmtiles", ProtomapsBuilds.Pick(builds, null).Key);
        Assert.Equal("https://build.protomaps.com/20261130.pmtiles", ProtomapsBuilds.Pick(builds, "20261130").Url);
        Assert.Throws<ArgumentException>(() => ProtomapsBuilds.Pick(builds, "20261203"));
        Assert.Throws<ArgumentException>(() => ProtomapsBuilds.Pick(builds, "20200101"));
    }

    [Fact]
    public void Groups_copies_into_ranges_with_small_gaps()
    {
        CopyChunk[] chunks = [new(0, 10, 0), new(10, 10, 10), new(25, 5, 20), new(100, 10, 25), new(5, 5, 35), new(110, 50, 40)];
        var ranges = ExtractPlanner.GroupRanges(chunks, maxGap: 8, maxRange: 64);

        // 0–30 (gap of 5 downloaded), 100–110 (gap of 70 too big), 5–10 (a reused content before the previous), 110–160.
        Assert.Equal([new(0, 30, 0, 3), new(100, 10, 3, 1), new(5, 5, 4, 1), new(110, 50, 5, 1)], ranges);
        Assert.Equal([new(0, 20, 0, 2), new(25, 5, 2, 1), new(100, 10, 3, 1), new(5, 5, 4, 1), new(110, 50, 5, 1)],
            ExtractPlanner.GroupRanges(chunks, maxGap: 8, maxRange: 25));
    }
}
