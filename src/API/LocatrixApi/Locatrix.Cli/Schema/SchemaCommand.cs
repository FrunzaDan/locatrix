namespace Locatrix.Cli.Schema;

/// <summary>
/// <c>locatrix schema</c>: writes the JSON Schemas of the published artifacts (<see cref="ArtifactSchemas"/>) into
/// <c>schema/</c> at the repository root, removing schema files it no longer writes; <c>--check</c> only compares and
/// fails when a file differs (ADR-0033). Run it after changing a <c>Locatrix.Domain</c> record or its doc comments, then
/// <c>npm run schema:types</c> in <c>src/UI</c> for the TypeScript interfaces.
/// </summary>
public static class SchemaCommand
{
    public const string Usage = """
        Usage: locatrix schema [--check] [--out <dir>]

          --check      Compare only: exit 1 when a schema file is missing, stale or not written by this command
          --out <dir>  Schema folder (default: <repo>/schema)
        """;

    public static int Run(string[] args, string repoRoot)
    {
        ArgumentNullException.ThrowIfNull(args);
        if (args.Contains("-h") || args.Contains("--help"))
        {
            Console.WriteLine(Usage);
            return 0;
        }

        var i = Array.IndexOf(args, "--out");
        var folder = Path.GetFullPath(i >= 0 && i + 1 < args.Length ? args[i + 1] : Path.Combine(repoRoot, ArtifactSchemas.FolderName));
        var differences = Differences(folder, ArtifactSchemas.Build());
        if (args.Contains("--check"))
        {
            foreach (var difference in differences)
            {
                Console.Error.WriteLine(difference);
            }

            if (differences.Count > 0)
            {
                Console.Error.WriteLine($"The artifact schemas in {folder} are stale: run `{ArtifactSchemas.Command}`.");
                return 1;
            }

            Console.WriteLine($"The artifact schemas in {folder} are up to date.");
            return 0;
        }

        Directory.CreateDirectory(folder);
        var schemas = ArtifactSchemas.Build();
        foreach (var schema in schemas)
        {
            File.WriteAllText(Path.Combine(folder, schema.FileName), schema.Text);
        }

        foreach (var stale in Directory.GetFiles(folder, "*.schema.json").Where(f => schemas.All(s => s.FileName != Path.GetFileName(f))))
        {
            File.Delete(stale);
        }

        Console.WriteLine($"Wrote {schemas.Count} schemas to {folder}{(differences.Count > 0 ? $" ({differences.Count} changed)" : " (no change)")}.");
        return 0;
    }

    /// <summary>One line per schema file that is missing, differs from <paramref name="expected"/> or is not one of them.</summary>
    public static IReadOnlyList<string> Differences(string folder, IReadOnlyList<ArtifactSchema> expected)
    {
        ArgumentNullException.ThrowIfNull(expected);
        var differences = new List<string>();
        foreach (var schema in expected)
        {
            var file = Path.Combine(folder, schema.FileName);
            if (!File.Exists(file))
            {
                differences.Add($"missing: {schema.FileName}");
            }
            else if (File.ReadAllText(file) != schema.Text)
            {
                differences.Add($"stale: {schema.FileName}");
            }
        }

        if (Directory.Exists(folder))
        {
            differences.AddRange(Directory.GetFiles(folder, "*.schema.json")
                .Select(Path.GetFileName)
                .Where(name => expected.All(s => s.FileName != name))
                .Order(StringComparer.Ordinal)
                .Select(name => $"not generated: {name}"));
        }

        return differences;
    }
}
