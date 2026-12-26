// R115-16 — attributs par DÉFAUT de chaque type d'entité vivante, lus dans le jeu Java 26.3 (DefaultAttributes) : ce qu'un jeu reprend quand
// l'entrée manque. Sortie : docs/reference/java-attributs-defaut-26.3.v1.json.  java -cp "$(node tools/java/classpath.mjs 26.3)" AttributsDefautJava.java
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.ai.attributes.*;
import java.util.*;
public class AttributsDefautJava {
  @SuppressWarnings("unchecked")
  public static void main(String[] a) throws Exception {
    net.minecraft.SharedConstants.tryDetectVersion(); net.minecraft.server.Bootstrap.bootStrap();
    StringBuilder s = new StringBuilder("{\n"); boolean p = true;
    for (EntityType<?> t : BuiltInRegistries.ENTITY_TYPE) {
      if (!DefaultAttributes.hasSupplier(t)) continue;
      AttributeSupplier sup = DefaultAttributes.getSupplier((EntityType<? extends LivingEntity>) t);
      TreeMap<String, Double> m = new TreeMap<>();
      BuiltInRegistries.ATTRIBUTE.listElements().forEach(h -> { if (sup.hasAttribute(h)) m.put(h.key().identifier().toString(), sup.getBaseValue(h)); });
      if (!p) s.append(",\n"); p = false;
      s.append("  \"").append(BuiltInRegistries.ENTITY_TYPE.getKey(t)).append("\": {");
      boolean q = true; for (var e : m.entrySet()) { if (!q) s.append(", "); q = false; s.append('"').append(e.getKey()).append("\": ").append(e.getValue()); }
      s.append('}');
    }
    System.out.println("@@" + s + "\n}");
  }
}
