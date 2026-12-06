using System.Globalization;
using System.IO.Compression;
using System.Xml.Linq;

namespace Locatrix.BusinessLogic.Core.Formats.FileGdb;

/// <summary>
/// A coded-value domain of a geodatabase (e.g. <c>dNaturalHazardCategoryValue</c>): code → label. Codes are kept as
/// written in the definition (numbers for integer fields, text for string fields).
/// </summary>
public sealed record GdbCodedDomain(string Name, IReadOnlyDictionary<string, string> Values)
{
    /// <summary>The label of an integer code, or null when the domain does not list it.</summary>
    public string? LabelOf(long code) => Values.GetValueOrDefault(code.ToString(CultureInfo.InvariantCulture));
}

/// <summary>What <c>GDB_Items</c> says about the tables: coded-value domains and the domain each field uses.</summary>
public sealed record GdbItems(
    IReadOnlyDictionary<string, GdbCodedDomain> Domains,
    IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>> FieldDomains)
{
    /// <summary>The coded-value domain a field is bound to, or an exception when it has none.</summary>
    public GdbCodedDomain DomainOf(string table, string field) =>
        FieldDomains.TryGetValue(table, out var fields) && fields.TryGetValue(field, out var domain) && Domains.TryGetValue(domain, out var coded)
            ? coded
            : throw new InvalidDataException($"FileGDB: field {table}.{field} has no coded-value domain.");
}

/// <summary>
/// A zipped FileGDB (one <c>*.gdb/</c> folder), read in place without extracting it (ADR-0017). Table entries are
/// inflated as streams; only the small <c>.gdbtablx</c> offset files are held in memory. Not thread-safe: open one
/// archive per thread.
/// </summary>
public sealed class FileGdbArchive : IDisposable
{
    private readonly ZipArchive _zip;
    private readonly string _folder;
    private readonly Dictionary<string, int> _catalog;

    private FileGdbArchive(ZipArchive zip, string folder)
    {
        _zip = zip;
        _folder = folder;
        var catalog = Table(1, "GDB_SystemCatalog");
        _catalog = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        foreach (var row in catalog.Rows("Name"))
        {
            _catalog[row.Text("Name") ?? ""] = row.Fid;
        }
    }

    /// <summary>Table name → table number (the <c>aXXXXXXXX</c> file), from <c>GDB_SystemCatalog</c>.</summary>
    public IReadOnlyDictionary<string, int> Catalog => _catalog;

    public static FileGdbArchive Open(string zipPath) => Open(File.OpenRead(zipPath));

    public static FileGdbArchive Open(Stream zipStream)
    {
        var zip = new ZipArchive(zipStream, ZipArchiveMode.Read, leaveOpen: false);
        try
        {
            var folders = zip.Entries
                .Select(e => e.FullName)
                .Where(n => n.Contains(".gdb/", StringComparison.OrdinalIgnoreCase))
                .Select(n => n[..(n.IndexOf(".gdb/", StringComparison.OrdinalIgnoreCase) + 5)])
                .Distinct(StringComparer.Ordinal)
                .ToList();
            if (folders.Count != 1)
            {
                throw new InvalidDataException($"The zip holds {folders.Count} FileGDB folders; exactly one was expected.");
            }

            return new FileGdbArchive(zip, folders[0]);
        }
        catch
        {
            zip.Dispose();
            throw;
        }
    }

    /// <summary>Whether the catalog lists the table and its file is in the zip (a catalogue entry can lack its file).</summary>
    public bool HasTable(string name) =>
        _catalog.TryGetValue(name, out var id) && _zip.GetEntry(_folder + $"a{id:x8}.gdbtable") is not null;

    /// <summary>Opens a table by its catalog name.</summary>
    public GdbTable OpenTable(string name) =>
        _catalog.TryGetValue(name, out var id) ? Table(id, name) : throw new InvalidDataException($"FileGDB: no table named '{name}'.");

    /// <summary>Reads the coded-value domains and each table's field → domain bindings from <c>GDB_Items</c>.</summary>
    public GdbItems ReadItems()
    {
        var domains = new Dictionary<string, GdbCodedDomain>(StringComparer.Ordinal);
        var fieldDomains = new Dictionary<string, IReadOnlyDictionary<string, string>>(StringComparer.OrdinalIgnoreCase);
        foreach (var row in OpenTable("GDB_Items").Rows("Name", "Definition"))
        {
            if (row.Text("Definition") is not { Length: > 0 } definition)
            {
                continue;
            }

            var root = XElement.Parse(definition);
            if (root.Name.LocalName == "GPCodedValueDomain2")
            {
                var domain = ParseDomain(root);
                domains[domain.Name] = domain;
            }
            else if (root.Element("GPFieldInfoExs") is { } fields && row.Text("Name") is { Length: > 0 } table)
            {
                fieldDomains[table] = fields.Elements("GPFieldInfoEx")
                    .Where(f => f.Element("DomainName") is not null)
                    .ToDictionary(f => (string)f.Element("Name")!, f => (string)f.Element("DomainName")!, StringComparer.OrdinalIgnoreCase);
            }
        }

        return new GdbItems(domains, fieldDomains);
    }

    public static GdbCodedDomain ParseDomain(XElement root)
    {
        var name = (string?)root.Element("DomainName") ?? throw new InvalidDataException("FileGDB: a coded-value domain has no name.");
        var values = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var coded in root.Element("CodedValues")?.Elements("CodedValue") ?? [])
        {
            var code = (string?)coded.Element("Code") ?? throw new InvalidDataException($"FileGDB: domain {name} has a value without a code.");
            if (!values.TryAdd(code, (string?)coded.Element("Name") ?? ""))
            {
                throw new InvalidDataException($"FileGDB: domain {name} repeats code {code}.");
            }
        }

        return new GdbCodedDomain(name, values);
    }

    private GdbTable Table(int id, string name)
    {
        var stem = _folder + $"a{id:x8}";
        if (_zip.GetEntry(stem + ".cdf") is not null)
        {
            throw new FileGdbNotSupportedException($"FileGDB table {name} is compressed (.cdf), which is not supported.");
        }

        var table = _zip.GetEntry(stem + ".gdbtable") ?? throw new InvalidDataException($"FileGDB: {stem}.gdbtable ({name}) is missing.");
        var offsets = _zip.GetEntry(stem + ".gdbtablx") ?? throw new InvalidDataException($"FileGDB: {stem}.gdbtablx ({name}) is missing.");
        byte[] tablx;
        using (var s = offsets.Open())
        using (var buffer = new MemoryStream(checked((int)offsets.Length)))
        {
            s.CopyTo(buffer);
            tablx = buffer.ToArray();
        }

        return GdbTable.Open(name, table.Open, tablx);
    }

    public void Dispose() => _zip.Dispose();
}
