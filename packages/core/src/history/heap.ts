/**
 * A binary min-heap of searches' entries: a cost, a cell and an owner, ordered by cost, then cell, then owner, so that
 * ties always break the same way.
 */
export class SearchHeap {
  private readonly costs: number[] = [];
  private readonly cells: number[] = [];
  private readonly owners: number[] = [];

  get size(): number {
    return this.costs.length;
  }

  private less(a: number, b: number): boolean {
    const { costs, cells, owners } = this;
    if (costs[a] !== costs[b]) return costs[a]! < costs[b]!;
    if (cells[a] !== cells[b]) return cells[a]! < cells[b]!;
    return owners[a]! < owners[b]!;
  }

  private swap(a: number, b: number): void {
    const { costs, cells, owners } = this;
    [costs[a], costs[b]] = [costs[b]!, costs[a]!];
    [cells[a], cells[b]] = [cells[b]!, cells[a]!];
    [owners[a], owners[b]] = [owners[b]!, owners[a]!];
  }

  push(cost: number, cell: number, owner: number): void {
    this.costs.push(cost);
    this.cells.push(cell);
    this.owners.push(owner);
    let at = this.costs.length - 1;
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if (!this.less(at, parent)) break;
      this.swap(at, parent);
      at = parent;
    }
  }

  /** Takes the least entry into `out` as [cost, cell, owner]. */
  pop(out: [number, number, number]): void {
    const { costs, cells, owners } = this;
    out[0] = costs[0]!;
    out[1] = cells[0]!;
    out[2] = owners[0]!;
    const last = costs.length - 1;
    if (last > 0) this.swap(0, last);
    costs.pop();
    cells.pop();
    owners.pop();
    let at = 0;
    for (;;) {
      const left = 2 * at + 1;
      const right = left + 1;
      let least = at;
      if (left < last && this.less(left, least)) least = left;
      if (right < last && this.less(right, least)) least = right;
      if (least === at) break;
      this.swap(at, least);
      at = least;
    }
  }
}
