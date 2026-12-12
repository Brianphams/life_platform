import { SearchPage } from "../../components/search-page";
export const metadata = {
  title: "Tìm kiếm",
  robots: { index: false, follow: false },
};
export default function SearchRoute() {
  return <SearchPage />;
}
