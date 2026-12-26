// R128-28 : ce dont dépendent les propriétés Java calculées des voisins (barrière, vitre, barreaux, escalier, poudre de redstone, feu, liane, bloc musical…),
// demandé au JEU (jar 26.3) pour CHAQUE état de bloc. Sortie : docs/reference/java-connexions-26.3.v1.json (via build-connexions-java.mjs).
import java.util.*; import java.lang.reflect.*;
import net.minecraft.core.*; import net.minecraft.world.level.EmptyBlockGetter; import net.minecraft.world.level.block.*; import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.core.registries.BuiltInRegistries;
public class ConnexionsJava {
  static final Direction[] D = {Direction.DOWN, Direction.UP, Direction.NORTH, Direction.SOUTH, Direction.WEST, Direction.EAST};
  public static void main(String[] a) throws Exception {
    net.minecraft.SharedConstants.tryDetectVersion(); net.minecraft.server.Bootstrap.bootStrap(); var g = EmptyBlockGetter.INSTANCE; var p = BlockPos.ZERO; var out = new StringBuilder();
    Method ig = null; for (Method m : FireBlock.class.getDeclaredMethods()) if (m.getName().equals("getIgniteOdds") && m.getParameterCount() == 1) ig = m; ig.setAccessible(true);
    out.append("{\"instruments\":["); var ins = net.minecraft.world.level.block.state.properties.NoteBlockInstrument.values(); for (int i = 0; i < ins.length; i++) out.append(i > 0 ? "," : "").append("[\"").append(ins[i].getSerializedName()).append("\",").append(ins[i].worksAboveNoteBlock()).append("]");
    out.append("],\"blocs\":{"); boolean n = false; int erreurs = 0;
    for (Block b : BuiltInRegistries.BLOCK) { out.append(n ? ",\n" : "\n").append("\"").append(BuiltInRegistries.BLOCK.getKey(b)).append("\":["); n = true; boolean v = false;
      var cls = b instanceof FenceBlock ? "fence" : b instanceof IronBarsBlock ? "pane" : b instanceof FenceGateBlock ? "gate" : b instanceof StairBlock ? "stairs" : b instanceof DiodeBlock ? "diode" : b instanceof SnowyBlock ? "snowy" : b instanceof LeavesBlock ? "leaves" : ""; out.append("\"").append(cls).append("\"");
      for (BlockState s : b.getStateDefinition().getPossibleStates()) { long m = 0; try {
          for (int i = 0; i < 6; i++) if (s.isFaceSturdy(g, p, D[i])) m |= 1L << i;
          if (s.isRedstoneConductor(g, p)) m |= 1L << 6;
          if (s.shouldRedstoneWireConnectTo(g, p, null)) m |= 1L << 7; for (int i = 2; i < 6; i++) if (s.shouldRedstoneWireConnectTo(g, p, D[i])) m |= 1L << (6 + i);
          if ((Integer) ig.invoke(Blocks.FIRE, s) > 0) m |= 1L << 12;
          if (MultifaceBlock.canAttachTo(g, Direction.DOWN, p, s) || MultifaceBlock.canAttachTo(g, Direction.UP, p, s)) m |= 1L << 13;
          if (Block.isExceptionForConnection(s)) m |= 1L << 14; if (b.hasDynamicShape()) m |= 1L << 15; m |= ((long) s.instrument().ordinal()) << 16;
        } catch (Throwable e) { m = -1; erreurs++; System.err.println(s + " " + e); }
        out.append(",").append(m); v = true; } out.append("]"); }
    out.append("}}"); java.nio.file.Files.writeString(java.nio.file.Path.of(a[0]), out); System.err.println("erreurs " + erreurs);
  }
}
