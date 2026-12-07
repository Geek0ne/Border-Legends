/**
 * 边境传说 - three/examples 子模块类型补充
 *
 * @types/three@0.170 未包含 examples/jsm 下模块的类型声明，
 * 此处补足本项目实际用到的接口，避免 TS7016（隐式 any）。
 */

declare module 'three/examples/jsm/utils/BufferGeometryUtils.js' {
  import { BufferGeometry } from 'three';

  /**
   * 合并多个 BufferGeometry 为一个几何体（顶点属性需一致）
   * @param geometries 待合并几何体列表
   * @param useGroups 是否按几何体分组（保留材质分组）
   */
  export function mergeGeometries(
    geometries: BufferGeometry[],
    useGroups?: boolean
  ): BufferGeometry | null;
}
