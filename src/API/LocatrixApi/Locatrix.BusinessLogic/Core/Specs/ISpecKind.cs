using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Core.Specs;

/// <summary>
/// One kind of dataset spec file (ADR-0031, ADR-0060): the value of the file's <c>kind</c> member, how one file of that
/// kind is read and checked, and the builders its specs become. A new kind is one class registered in
/// <see cref="SpecKindRegistry.All"/> plus its shape in <c>dataset-spec.schema.json</c>; the loader and the DI file
/// need no change.
/// </summary>
public interface ISpecKind
{
    /// <summary>The <c>kind</c> member's value, lower-case words joined by '-' (such as "tempo-locality").</summary>
    string Kind { get; }

    /// <summary>
    /// Reads one file of this kind and checks it: deserialise strictly with <see cref="SpecFileChecker.Deserialize{T}"/>,
    /// check with the checker's helpers (every failure names the file), read texts with <see cref="SpecFileChecker.Text"/>.
    /// The loader then checks the id against the file name and country, the category against the folder, and the
    /// declared checks against <see cref="SpecFileResult.Indicators"/>.
    /// </summary>
    SpecFileResult Load(string json, SpecFileChecker check);

    /// <summary>Adds the builders for this kind's specs (every spec <see cref="Load"/> returned, in file order).</summary>
    void AddBuilders(IServiceCollection services, IReadOnlyList<object> specs);
}

/// <summary>
/// One spec file as its kind read it: the dataset id and category it declares, the kind's own spec object (handed back
/// to <see cref="ISpecKind.AddBuilders"/>), the indicators it defines and its <c>checks</c> block (ADR-0055), if the
/// kind takes one.
/// </summary>
public sealed record SpecFileResult(
    string Id, string Category, object Spec, IReadOnlyList<IndicatorDefinition> Indicators, SpecChecksFile? Checks = null);

/// <summary>
/// A kind with a typed file record and a typed spec: <typeparamref name="TFile"/> is the JSON shape (read strictly),
/// <typeparamref name="TSpec"/> what its builders take.
/// </summary>
public abstract class SpecKind<TFile, TSpec> : ISpecKind
    where TSpec : class
{
    public abstract string Kind { get; }

    public SpecFileResult Load(string json, SpecFileChecker check)
    {
        ArgumentNullException.ThrowIfNull(check);
        return Read(check.Deserialize<TFile>(json), check);
    }

    public void AddBuilders(IServiceCollection services, IReadOnlyList<object> specs)
    {
        ArgumentNullException.ThrowIfNull(specs);
        AddBuilders(services, [.. specs.Cast<TSpec>()]);
    }

    /// <summary>Checks the deserialised file and returns its spec (as <see cref="SpecFileResult.Spec"/>).</summary>
    protected abstract SpecFileResult Read(TFile file, SpecFileChecker check);

    protected abstract void AddBuilders(IServiceCollection services, IReadOnlyList<TSpec> specs);
}

/// <summary>
/// Every <see cref="ISpecKind"/> the loader knows (ADR-0060): the kinds of every module of <see cref="PipelineModules.All"/>
/// (<see cref="IPipelineModule.Kinds"/>), sorted by kind. A file whose kind is not here stops the build.
/// </summary>
public static class SpecKindRegistry
{
    public static IReadOnlyList<ISpecKind> All { get; } =
        [.. PipelineModules.All.SelectMany(m => m.Kinds).OrderBy(k => k.Kind, StringComparer.Ordinal)];

    /// <summary>The registered kind named <paramref name="kind"/>, or null.</summary>
    public static ISpecKind? Find(string kind) => All.FirstOrDefault(k => k.Kind == kind);

    /// <summary>Every kind name the loader accepts, sorted.</summary>
    public static IReadOnlyList<string> Names { get; } = [.. All.Select(k => k.Kind)];

    /// <summary>Adds the builders of every spec file of <paramref name="kinds"/> (a module's <see cref="IPipelineModule.Kinds"/>), kind by kind.</summary>
    public static void AddBuilders(IServiceCollection services, IEnumerable<ISpecKind> kinds, DatasetSpecs specs)
    {
        ArgumentNullException.ThrowIfNull(kinds);
        ArgumentNullException.ThrowIfNull(specs);
        foreach (var kind in kinds)
        {
            kind.AddBuilders(services, specs.OfKind(kind.Kind));
        }
    }
}
