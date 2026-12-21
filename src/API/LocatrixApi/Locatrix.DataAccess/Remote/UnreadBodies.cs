namespace Locatrix.DataAccess.Remote;

/// <summary>What the HTTP clients do with a body whose headers already answered the question (a file that is unchanged).</summary>
internal static class UnreadBodies
{
    /// <summary>
    /// The most of an unread body the client still reads, to reuse the connection, when a response is disposed (.NET's
    /// default: 1 MB). Beyond it the connection is closed, which stops the transfer; without this, each of the hundreds of
    /// files found unchanged would cost up to 1 MB.
    /// </summary>
    public const int MaxDrain = 1 << 16;
}
