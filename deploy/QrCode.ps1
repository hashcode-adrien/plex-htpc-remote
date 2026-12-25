# Affiche une adresse en QR code dans la console, sans dépendance ni service en ligne. Compatible PowerShell 5.1.
# Encodeur réduit au besoin : octets, correction L, versions 1 à 5 (106 caractères au plus), masque 0.
Add-Type -TypeDefinition @"
using System; using System.Collections.Generic; using System.Text;
public static class PlexRemoteQr {
  static int Mul(int a, int b) { int r = 0; for (int i = 7; i >= 0; i--) { r = (r << 1) ^ ((r >> 7) * 0x11D); if (((b >> i) & 1) != 0) r ^= a; } return r; }
  static void Add(List<bool> bits, int value, int count) { for (int i = count - 1; i >= 0; i--) bits.Add(((value >> i) & 1) != 0); }

  /// Modules [x, y], true = noir, sans marge.
  public static bool[,] Encode(string text) {
    int[] capacity = { 0, 19, 34, 55, 80, 108 }, ecCount = { 0, 7, 10, 15, 20, 26 };
    byte[] data = Encoding.UTF8.GetBytes(text);
    int v = 1; while (v <= 5 && data.Length + 2 > capacity[v]) v++;
    if (v > 5) throw new ArgumentException("Text too long for this QR encoder");
    var bits = new List<bool>();
    Add(bits, 4, 4); Add(bits, data.Length, 8);
    foreach (byte b in data) Add(bits, b, 8);
    Add(bits, 0, Math.Min(4, capacity[v] * 8 - bits.Count));
    while (bits.Count % 8 != 0) bits.Add(false);
    for (int pad = 0xEC; bits.Count < capacity[v] * 8; pad ^= 0xEC ^ 0x11) Add(bits, pad, 8);

    int n = ecCount[v];
    var gen = new int[n]; gen[n - 1] = 1;
    for (int i = 0, root = 1; i < n; i++, root = Mul(root, 2))
      for (int j = 0; j < n; j++) { gen[j] = Mul(gen[j], root); if (j + 1 < n) gen[j] ^= gen[j + 1]; }
    var rem = new int[n];
    for (int i = 0; i < bits.Count; i += 8) {
      int b = 0; for (int k = 0; k < 8; k++) b = (b << 1) | (bits[i + k] ? 1 : 0);
      int f = b ^ rem[0]; Array.Copy(rem, 1, rem, 0, n - 1); rem[n - 1] = 0;
      for (int j = 0; j < n; j++) rem[j] ^= Mul(gen[j], f);
    }
    foreach (int r in rem) Add(bits, r, 8);

    int size = 17 + 4 * v;
    var m = new bool[size, size]; var fixedModule = new bool[size, size];
    Action<int, int, bool> set = (x, y, on) => { if (x >= 0 && y >= 0 && x < size && y < size) { m[x, y] = on; fixedModule[x, y] = true; } };
    for (int i = 0; i < size; i++) { set(6, i, i % 2 == 0); set(i, 6, i % 2 == 0); }
    foreach (int[] c in new[] { new[] { 3, 3 }, new[] { size - 4, 3 }, new[] { 3, size - 4 } })
      for (int dy = -4; dy <= 4; dy++) for (int dx = -4; dx <= 4; dx++) { int d = Math.Max(Math.Abs(dx), Math.Abs(dy)); set(c[0] + dx, c[1] + dy, d != 2 && d != 4); }
    if (v >= 2) for (int dy = -2; dy <= 2; dy++) for (int dx = -2; dx <= 2; dx++) set(size - 7 + dx, size - 7 + dy, Math.Max(Math.Abs(dx), Math.Abs(dy)) != 1);
    int format = 1 << 3, check = format;
    for (int i = 0; i < 10; i++) check = (check << 1) ^ ((check >> 9) * 0x537);
    format = ((format << 10) | check) ^ 0x5412;
    Func<int, bool> fb = i => ((format >> i) & 1) != 0;
    for (int i = 0; i <= 5; i++) set(8, i, fb(i));
    set(8, 7, fb(6)); set(8, 8, fb(7)); set(7, 8, fb(8));
    for (int i = 9; i < 15; i++) set(14 - i, 8, fb(i));
    for (int i = 0; i < 8; i++) set(size - 1 - i, 8, fb(i));
    for (int i = 8; i < 15; i++) set(8, size - 15 + i, fb(i));
    set(8, size - 8, true);

    int bit = 0;
    for (int right = size - 1; right >= 1; right -= 2) {
      if (right == 6) right = 5;
      for (int vert = 0; vert < size; vert++) for (int j = 0; j < 2; j++) {
        int x = right - j, y = ((right + 1) & 2) == 0 ? size - 1 - vert : vert;
        if (fixedModule[x, y]) continue;
        bool on = bit < bits.Count && bits[bit]; bit++;
        m[x, y] = on ^ ((x + y) % 2 == 0);
      }
    }
    return m;
  }
}
"@

# Deux lignes de modules par ligne de texte (demi-bloc) : le code tient dans une fenêtre de 30 lignes.
function Show-QrCode([string]$Text) {
    $m = [PlexRemoteQr]::Encode($Text)
    $size = $m.GetLength(0); $margin = 4
    $dark = { param($x, $y) $x -ge 0 -and $y -ge 0 -and $x -lt $size -and $y -lt $size -and $m[$x, $y] }
    for ($y = -$margin; $y -lt $size + $margin; $y += 2) {
        for ($x = -$margin; $x -lt $size + $margin; $x++) {
            $top = if (& $dark $x $y) { 'Black' } else { 'White' }
            $bottom = if (& $dark $x ($y + 1)) { 'Black' } else { 'White' }
            Write-Host ([string][char]0x2580) -NoNewline -ForegroundColor $top -BackgroundColor $bottom
        }
        Write-Host ''
    }
}
