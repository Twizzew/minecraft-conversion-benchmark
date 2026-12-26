import net.minecraft.world.level.block.*;
import net.minecraft.world.level.block.state.properties.*;
import net.minecraft.world.level.EmptyBlockGetter;
import net.minecraft.core.BlockPos;
public class Bambou {
  public static void main(String[] a) throws Exception {
    net.minecraft.SharedConstants.tryDetectVersion(); net.minecraft.server.Bootstrap.bootStrap();
    var b = Blocks.BAMBOO.defaultBlockState();
    for (int age = 0; age <= 1; age++) for (int stage = 0; stage <= 1; stage++) {
      var s = b.setValue(BlockStateProperties.AGE_1, age).setValue(BlockStateProperties.STAGE, stage);
      var box = s.getShape(EmptyBlockGetter.INSTANCE, BlockPos.ZERO).bounds();
      System.out.println("BAMBOU age=" + age + " stage=" + stage + " largeur=" + String.format("%.4f", box.maxX - box.minX) + " pousse_aleatoire=" + s.isRandomlyTicking());
    }
  }
}
