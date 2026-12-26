// MCCB — palette des cartes Java (MapColor du jar), lue dans le code du jeu : couleur RGB de chaque octet de carte
// (identifiant de base × 4 + luminosité). Sert à comparer l'image d'une carte Bedrock (RGBA par pixel) à celle d'une
// carte Java (octets de palette). Aucune valeur écrite à la main.
//   java -cp <cp> MccbMapColors.java > docs/reference/java-map-colors.v1.json
import net.minecraft.SharedConstants;
import net.minecraft.server.Bootstrap;
import net.minecraft.world.level.material.MapColor;

public class MccbMapColors {
  public static void main(String[] a) {
    SharedConstants.tryDetectVersion();
    Bootstrap.bootStrap();
    StringBuilder sb = new StringBuilder();
    sb.append("{\n \"source\": \"MapColor.getColorFromPackedId (jar ").append(SharedConstants.getCurrentVersion().name()).append("), généré par MccbMapColors.java\",\n \"argb\": [");
    for (int i = 0; i < 256; i++) {
      int c;
      try { c = MapColor.getColorFromPackedId(i); } catch (Throwable t) { c = 0; }
      sb.append(i == 0 ? "" : ",").append(c);
    }
    sb.append("]\n}\n");
    System.out.print(sb);
  }
}
