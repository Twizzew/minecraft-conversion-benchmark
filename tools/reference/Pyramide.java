import java.lang.reflect.*;
public class Pyramide {
  public static void main(String[] a) throws Exception {
    net.minecraft.SharedConstants.tryDetectVersion(); net.minecraft.server.Bootstrap.bootStrap();
    Class<?> pyr = Class.forName("net.minecraft.world.level.chunk.status.ChunkPyramid");
    Object gen = pyr.getField("GENERATION_PYRAMID").get(null);
    Class<?> cs = Class.forName("net.minecraft.world.level.chunk.status.ChunkStatus");
    Method getStepTo = gen.getClass().getMethod("getStepTo", cs);
    for (Object st : (java.util.List<?>) cs.getMethod("getStatusList").invoke(null)) {
      Object step = getStepTo.invoke(gen, st);
      StringBuilder sb = new StringBuilder(String.valueOf(st)).append(" :");
      for (Method m : step.getClass().getMethods()) {
        if (m.getParameterCount() != 0 || m.getDeclaringClass() == Object.class) continue;
        String n = m.getName(); if (n.equals("hashCode") || n.equals("toString") || n.equals("task")) continue;
        Object v = m.invoke(step);
        if (v != null && v.getClass().getSimpleName().equals("ChunkDependencies")) {
          StringBuilder d = new StringBuilder();
          int sz = (int) v.getClass().getMethod("size").invoke(v);
          for (int r = 0; r < sz; r++) d.append(r).append("=").append(v.getClass().getMethod("get", int.class).invoke(v, r)).append(" ");
          sb.append(" ").append(n).append("[").append(d.toString().trim()).append("]");
        } else sb.append(" ").append(n).append("=").append(v);
      }
      System.out.println(sb);
    }
  }
}
