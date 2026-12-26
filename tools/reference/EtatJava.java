// Que fait le jeu Java 26.3 d'une propriété INCONNUE ou d'une valeur HORS DOMAINE dans un état de bloc lu d'une sauvegarde ?
// (palette d'une section : BlockState.CODEC, comme le chargement d'un chunk). Audit du 07/12/2026.
import net.minecraft.nbt.*;
import net.minecraft.world.level.block.state.BlockState;
import com.mojang.serialization.Dynamic;
public class EtatJava {
  static String CLE = "Name";
  static void lire(String nom, String[][] props) {
    CompoundTag t = new CompoundTag(); t.putString(CLE, nom); CompoundTag p = new CompoundTag(); /* CLE : Name (sauvegarde) ou id */
    for (String[] kv : props) p.putString(kv[0], kv[1]); t.put(CLE.equals("id") ? "properties" : "Properties", p);
    // BlockState.CODEC sur NbtOps : décodage d'une entrée de palette de section (comme tools/java/src/MccbNormalize.java)
    var r = BlockState.CODEC.parse(NbtOps.INSTANCE, t);
    System.out.println("ECRIT " + t + " -> LU " + r.result().map(Object::toString).orElse("REFUS") + (r.error().isPresent() ? " | message du jeu : " + r.error().get().message() : ""));
  }
  public static void main(String[] a) throws Exception {
    net.minecraft.SharedConstants.tryDetectVersion(); net.minecraft.server.Bootstrap.bootStrap();
    for (String cle : new String[]{"Name", "id"}) { CLE = cle; System.out.println("CLE " + cle);
    lire("minecraft:weeping_vines_plant", new String[][]{{"age", "5"}});
    lire("minecraft:oak_stairs", new String[][]{{"facing", "up"}, {"half", "top"}});
    lire("minecraft:oak_stairs", new String[][]{{"facing", "east"}, {"mccb", "1"}});
    lire("minecraft:lever", new String[][]{{"face", "wall"}, {"facing", "north"}, {"powered", "true"}}); }
  }
}
