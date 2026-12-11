import LibrarySidebarSection from "../../features/library/ui/LibrarySidebarSection";
import LibrarySidebarStats from "../../features/library/ui/LibrarySidebarStats";
import PlaylistSidebarSection from "../../features/playlist/ui/PlaylistSidebarSection";
import { LIBRARY_ROOT_LABEL } from "../../entities/library/rootLabel";
import SidebarScroll from "../../shared/ui/sidebar/SidebarScroll";
import SidebarShell from "../../shared/ui/sidebar/SidebarShell";

/** 左のサイドバー。節を並べて1本のスクロールに載せる（ADR-0041・ADR-0053） */
export default function AppSidebar() {
  return (
    <SidebarShell label={LIBRARY_ROOT_LABEL} footer={<LibrarySidebarStats />}>
      <SidebarScroll>
        <LibrarySidebarSection />
        <PlaylistSidebarSection />
      </SidebarScroll>
    </SidebarShell>
  );
}
