namespace Locatrix.BusinessLogic.Sources.Osm;

/// <summary>
/// Which OpenStreetMap elements a count or layer takes, declared as data (ADR-0036): an element is taken when its tags
/// meet any condition of <see cref="Match"/> and none of <see cref="Except"/>. A condition maps tag keys to accepted
/// values; every key of a condition must be present with one of its values.
/// </summary>
public sealed class OsmTagFilter
{
    private readonly (string Key, string[] Values)[][] match;
    private readonly (string Key, string[] Values)[][] except;

    public OsmTagFilter(
        IReadOnlyList<IReadOnlyDictionary<string, IReadOnlyList<string>>> match,
        IReadOnlyList<IReadOnlyDictionary<string, IReadOnlyList<string>>>? except = null)
    {
        ArgumentNullException.ThrowIfNull(match);
        Match = match;
        Except = except ?? [];
        this.match = Compile(Match);
        this.except = Compile(Except);
    }

    public IReadOnlyList<IReadOnlyDictionary<string, IReadOnlyList<string>>> Match { get; }

    public IReadOnlyList<IReadOnlyDictionary<string, IReadOnlyList<string>>> Except { get; }

    /// <summary>"amenity=hospital", … : every key=value pair the conditions name, in file order.</summary>
    public IEnumerable<string> Pairs => Match.Concat(Except).SelectMany(c => c.SelectMany(kv => kv.Value.Select(v => $"{kv.Key}={v}")));

    /// <summary>For the PBF reader's first pass (the reader's reused tag list).</summary>
    public bool Matches(OsmTags tags) => tags.Count > 0 && Meets(match, new TagView(tags, null)) && !Meets(except, new TagView(tags, null));

    /// <summary>For elements already read (their copied tags).</summary>
    public bool Matches(IReadOnlyDictionary<string, string> tags) =>
        tags.Count > 0 && Meets(match, new TagView(null, tags)) && !Meets(except, new TagView(null, tags));

    /// <summary>
    /// "amenity=pharmacy": the tags of the first condition of <see cref="Match"/> an element meets, as the element has
    /// them (several keys joined by "; "); null when it meets none.
    /// </summary>
    public string? MatchedBy(IReadOnlyDictionary<string, string> tags)
    {
        ArgumentNullException.ThrowIfNull(tags);
        var view = new TagView(null, tags);
        foreach (var condition in match)
        {
            if (Meets([condition], view))
            {
                return string.Join("; ", condition.Select(c => $"{c.Key}={tags[c.Key]}"));
            }
        }

        return null;
    }

    private static bool Meets((string Key, string[] Values)[][] conditions, TagView tags)
    {
        foreach (var condition in conditions)
        {
            var all = true;
            foreach (var (key, values) in condition)
            {
                if (tags[key] is not { } value || Array.IndexOf(values, value) < 0)
                {
                    all = false;
                    break;
                }
            }

            if (all)
            {
                return true;
            }
        }

        return false;
    }

    private readonly record struct TagView(OsmTags? Reader, IReadOnlyDictionary<string, string>? Copy)
    {
        public string? this[string key] => Reader is not null ? Reader[key] : Copy!.TryGetValue(key, out var value) ? value : null;
    }

    private static (string Key, string[] Values)[][] Compile(IReadOnlyList<IReadOnlyDictionary<string, IReadOnlyList<string>>> conditions) =>
        [.. conditions.Select(c => c.Select(kv => (kv.Key, kv.Value.ToArray())).ToArray())];
}
