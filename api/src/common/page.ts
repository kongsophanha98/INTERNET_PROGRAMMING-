// The shape of every paginated list: the items of this page, and enough to draw the pager
export interface Page<T> {
  items: T[];
  total: number; // all matching rows, not only this page
  page: number;
  pageSize: number;
}
