package app.combined.client;

final class Bytes {
    private Bytes() {}

    /** Where `what` starts in `in`, from `from` up to `to`, or -1. */
    static int find(byte[] in, int from, int to, byte[] what) {
        outer:
        for (int i = Math.max(0, from); i + what.length <= to; i++) {
            for (int k = 0; k < what.length; k++) if (in[i + k] != what[k]) continue outer;
            return i;
        }
        return -1;
    }
}
