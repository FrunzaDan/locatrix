using System.Text.Json;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Places;

namespace Locatrix.Tests.Products.Places;

/// <summary>
/// A place file with its credits list from the file the places share (contract 5), in the shape one place file had before: what the web
/// app downloads (<c>core/data/place-parts.ts</c>). Throws when a shared entry the file names is not there.
/// </summary>
internal sealed record WholePlace(
    string Id, string Name, string Level, string? ParentId, string Version, IReadOnlyList<CreditContent> Contents, PlacePeers Peers,
    IReadOnlyList<string> Neighbours, IReadOnlyList<PlaceDataset> Datasets, IReadOnlyList<string> Missing)
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    public static WholePlace Read(IReadOnlyDictionary<string, byte[]> files, string path)
    {
        var place = JsonSerializer.Deserialize<PlaceArtifact>(files[path], Web)!;
        var contents = JsonSerializer.Deserialize<PlaceContents>(files[place.ContentsPath], Web)!;
        var credits = new List<CreditContent>();
        foreach (var dataset in place.Datasets)
        {
            var content = contents.Contents.Single(c => c.Id == dataset.Id && c.Version == dataset.Version);
            var own = dataset.Indicators.Select(i => i.Id).ToHashSet(StringComparer.Ordinal);
            var notes = content.Computed?.Where(n => own.Contains(n.Indicator) && (n.Level is null || n.Level == place.Level)).Select(n => n.Note).ToList();
            credits.Add(new CreditContent(content.Type, content.Id, content.Title, content.Licence, content.Sources, notes is { Count: > 0 } ? notes : null));
        }

        return new WholePlace(place.Id, place.Name, place.Level, place.ParentId, place.Version, credits, place.Peers, place.Neighbours, place.Datasets, place.Missing);
    }
}
