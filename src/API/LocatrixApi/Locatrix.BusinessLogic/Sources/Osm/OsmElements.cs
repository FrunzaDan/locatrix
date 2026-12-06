namespace Locatrix.BusinessLogic.Sources.Osm;
/// <summary>The file header of an OSM PBF file (HeaderBlock). Geofabrik writes the snapshot time as the replication timestamp.</summary>
/// <param name="Bbox">[west, south, east, north] in degrees, when the file states it.</param>
public sealed record OsmPbfHeader(
    IReadOnlyList<string> RequiredFeatures,
    IReadOnlyList<string> OptionalFeatures,
    string? WritingProgram,
    string? Source,
    DateTimeOffset? ReplicationTimestamp,
    long? ReplicationSequence,
    string? ReplicationBaseUrl,
    double[]? Bbox);

/// <summary>Elements read by one pass over a file.</summary>
public sealed record OsmPbfSummary(OsmPbfHeader Header, int Blocks, long Nodes, long Ways, long Relations);

public enum OsmElementType
{
    Node = 0,
    Way = 1,
    Relation = 2,
}

public sealed record OsmMember(OsmElementType Type, long Id, string Role);

/// <summary>
/// The tags of the element being read. The reader reuses one instance: copy what you need during the call.
/// </summary>
public sealed class OsmTags
{
    private readonly List<KeyValuePair<string, string>> tags = [];

    public int Count => tags.Count;

    public string? this[string key]
    {
        get
        {
            foreach (var (k, v) in tags)
            {
                if (k == key)
                {
                    return v;
                }
            }

            return null;
        }
    }

    public bool Is(string key, string value) => this[key] == value;

    public IReadOnlyDictionary<string, string> ToDictionary()
    {
        var copy = new Dictionary<string, string>(tags.Count, StringComparer.Ordinal);
        foreach (var (k, v) in tags)
        {
            copy[k] = v;
        }

        return copy;
    }

    internal void Clear() => tags.Clear();

    internal void Add(string key, string value) => tags.Add(new(key, value));
}

/// <summary>Receives the elements of a pass. Elements a handler does not want are not decoded.</summary>
public abstract class OsmHandler
{
    public virtual bool WantsNodes => true;

    public virtual bool WantsWays => true;

    public virtual bool WantsRelations => true;

    /// <param name="latitude">Degrees, rounded to the file's granularity (100 nanodegrees by default).</param>
    public virtual void Node(long id, double latitude, double longitude, OsmTags tags)
    {
    }

    /// <param name="nodeIds">The way's node ids, in order; reused by the reader, copy them to keep them.</param>
    public virtual void Way(long id, IReadOnlyList<long> nodeIds, OsmTags tags)
    {
    }

    public virtual void Relation(long id, IReadOnlyList<OsmMember> members, OsmTags tags)
    {
    }
}
