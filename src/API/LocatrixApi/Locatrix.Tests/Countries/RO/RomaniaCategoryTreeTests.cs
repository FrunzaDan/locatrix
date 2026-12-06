using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Countries.RO;

/// <summary>ADR-0047: the category tree of Romania's catalog content is one level deep and its aliases are free ids.</summary>
public sealed class RomaniaCategoryTreeTests
{
    private static readonly IReadOnlyList<CategoryInfo> All = RomaniaCatalogContent.Categories;

    [Fact]
    public void A_parent_is_a_top_level_category_of_the_list()
    {
        foreach (var child in All.Where(c => c.Parent is not null))
        {
            var parent = All.SingleOrDefault(c => c.Id == child.Parent);
            Assert.True(parent is not null, $"{child.Id}: its parent '{child.Parent}' is not a category.");
            Assert.True(parent!.Parent is null, $"{child.Id}: its parent '{child.Parent}' has a parent (one level only).");
        }
    }

    [Fact]
    public void An_alias_is_not_the_id_of_a_category_and_belongs_to_one_category()
    {
        var ids = All.Select(c => c.Id).ToHashSet(StringComparer.Ordinal);
        var aliases = All.SelectMany(c => c.Aliases ?? []).ToList();

        Assert.All(aliases, a => Assert.DoesNotContain(a, ids));
        Assert.Equal(aliases.Count, aliases.Distinct(StringComparer.Ordinal).Count());
        Assert.Contains(All, c => c.Id == Categories.Land && c.Aliases?.Contains(Categories.Administration) == true);
    }
}
