using System.Text.Json;
using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Common;

/// <summary>Published observations files for tests, in the layout the publisher writes (without credits).</summary>
internal static class ObservationFiles
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };

    /// <summary>A dataset's one file.</summary>
    public static byte[] Whole(string datasetId, string version, IEnumerable<Observation> observations) =>
        Bytes(("datasetId", datasetId), ("version", version), observations);

    /// <summary>One year of a dataset published per year.</summary>
    public static byte[] Year(string datasetId, string year, IEnumerable<Observation> observations) =>
        Bytes(("datasetId", datasetId), ("year", year), observations);

    /// <summary>The same observations as a file of the contract before: columns and rows.</summary>
    public static byte[] PreviousContract(string datasetId, IReadOnlyList<Observation> observations) =>
        JsonSerializer.SerializeToUtf8Bytes(new
        {
            schemaVersion = ContractVersion.Previous,
            datasetId,
            columns = ObservationRows.ColumnsOf(observations),
            rows = ObservationRows.Rows(observations),
        });

    private static byte[] Bytes((string, object?) id, (string, object?) of, IEnumerable<Observation> observations)
    {
        var members = new List<(string Name, object? Value)> { (PublishedFileVersion.Member, ContractVersion.Current), id, of };
        members.AddRange(ObservationLayout.Members([.. observations]).Where(m => m.Value is not null));
        return JsonSerializer.SerializeToUtf8Bytes(members.ToDictionary(m => m.Name, m => m.Value), Json);
    }
}
