import {
  emptyProfile,
  newItem,
  newSection,
  type CvDocument,
  type CvItem,
  type CvProfile,
  type CvSection,
} from "./model";

type SampleRole = {
  id: string;
  label: string;
  group: string;
  build: () => { profile: CvProfile; sections: CvSection[]; title: string };
};

const job = (
  title: string,
  subtitle: string,
  start: string,
  end: string,
  bullets: string[],
  extra: Partial<CvItem> = {},
) =>
  newItem({
    title,
    subtitle,
    start,
    end,
    current: !end,
    bullets,
    ...extra,
  });

const skills = (groups: [string, string[]][]) =>
  newSection("skills", {
    items: groups.map(([title, tags]) => newItem({ title, tags })),
  });

const languages = (list: [string, string, number][]) =>
  newSection("languages", {
    items: list.map(([title, subtitle, level]) => newItem({ title, subtitle, level })),
  });

const profile = (p: Partial<CvProfile>): CvProfile => ({ ...emptyProfile(), ...p });

export const SAMPLE_ROLES: SampleRole[] = [
  {
    id: "sales",
    label: "Nhân viên Kinh doanh (B2B)",
    group: "Kinh doanh & Marketing",
    build: () => ({
      title: "CV Kinh doanh",
      profile: profile({
        fullName: "Nguyễn Thành Đạt",
        headline: "Chuyên viên Kinh doanh B2B",
        email: "thanhdat.sales@email.com",
        phone: "0908 445 667",
        location: "TP. Hồ Chí Minh",
        linkedin: "linkedin.com/in/thanhdat-b2b",
      }),
      sections: [
        newSection("summary", {
          text: "Chuyên viên Kinh doanh B2B với 4 năm kinh nghiệm phát triển thị trường doanh nghiệp và chăm sóc khách hàng trọng điểm. Luôn hoàn thành trên 120% chỉ tiêu doanh số quý, có thế mạnh đàm phán hợp đồng giá trị lớn và xây dựng quan hệ đối tác dài hạn.",
        }),
        newSection("experience", {
          items: [
            job("Chuyên viên Kinh doanh B2B", "Công ty Giải pháp Doanh nghiệp MISA", "2022-03", "", [
              "Mở mới 85 khách hàng doanh nghiệp vừa và lớn, mang về 14 tỷ đồng doanh thu năm 2024.",
              "Đạt 132% chỉ tiêu năm và lọt top 3 nhân viên kinh doanh xuất sắc toàn khu vực phía Nam.",
              "Duy trì tỷ lệ gia hạn hợp đồng khách hàng cũ đạt 91% nhờ quy trình chăm sóc định kỳ.",
            ], { location: "TP. Hồ Chí Minh", tags: ["Bán hàng B2B", "Đàm phán", "CRM HubSpot"] }),
            job("Nhân viên Tư vấn Bán hàng", "Tập đoàn Viễn thông VNPT", "2020-07", "2022-02", [
              "Tư vấn gói giải pháp doanh nghiệp cho hơn 200 khách hàng tại khu vực TP.HCM.",
              "Hoàn thành trung bình 115% KPI hàng tháng và được thăng chức nhóm phó bán hàng.",
            ], { location: "TP. Hồ Chí Minh" }),
          ],
        }),
        newSection("education", {
          items: [job("Cử nhân Quản trị Kinh doanh", "Đại học Kinh tế TP.HCM", "2016-09", "2020-06", ["Tốt nghiệp loại Khá"])],
        }),
        skills([
          ["Kinh doanh", ["Phát triển khách hàng B2B", "Đàm phán hợp đồng", "Lập kế hoạch bán hàng", "Chăm sóc khách hàng"]],
          ["Công cụ", ["Salesforce", "HubSpot CRM", "Excel phân tích", "PowerPoint"]],
        ]),
        languages([["Tiếng Anh", "Giao tiếp thương mại (TOEIC 780)", 4]]),
        newSection("awards", {
          items: [newItem({ title: "Best Sales Representative 2024", subtitle: "MISA Khu vực phía Nam", end: "2024-12" })],
        }),
      ],
    }),
  },
  {
    id: "accounting",
    label: "Kế toán tổng hợp",
    group: "Tài chính & Kế toán",
    build: () => ({
      title: "CV Kế toán",
      profile: profile({
        fullName: "Lê Thị Minh Châu",
        headline: "Kế toán Tổng hợp",
        email: "minhchau.acc@email.com",
        phone: "0915 778 899",
        location: "Hà Nội",
        linkedin: "linkedin.com/in/minhchau-acc",
      }),
      sections: [
        newSection("summary", {
          text: "Kế toán tổng hợp với 5 năm kinh nghiệm tại doanh nghiệp thương mại và sản xuất quy mô 200+ nhân sự. Thành thạo lập báo cáo tài chính theo chuẩn VAS, quyết toán thuế GTGT/TNDN/TNCN và kiểm soát dòng tiền chặt chẽ, chưa từng phát sinh phạt chậm nộp.",
        }),
        newSection("experience", {
          items: [
            job("Kế toán Tổng hợp", "Công ty Cổ phần Thực phẩm Tân Phát", "2021-06", "", [
              "Lập báo cáo tài chính quý/năm và báo cáo quản trị đúng hạn 100%, phục vụ kiểm toán độc lập.",
              "Trực tiếp thực hiện quyết toán thuế kỳ 2021–2023 với cơ quan thuế, tối ưu chi phí hợp lệ 420 triệu đồng.",
              "Chuẩn hóa quy trình đối chiếu công nợ trên MISA AMIS, rút ngắn thời gian khóa sổ từ 7 ngày xuống 3 ngày.",
            ], { location: "Hà Nội", tags: ["MISA AMIS", "HTKK", "VAS", "Excel nâng cao"] }),
            job("Kế toán Công nợ & Thuế", "Công ty TNHH Thương mại Á Âu", "2019-07", "2021-05", [
              "Kiểm soát công nợ của 150 nhà cung cấp và 300 đại lý phân phối với độ chính xác tuyệt đối.",
              "Kê khai thuế GTGT, TNCN hàng tháng và phát hành hơn 800 hóa đơn điện tử mỗi quý.",
            ], { location: "Hà Nội" }),
          ],
        }),
        newSection("education", {
          items: [job("Cử nhân Kế toán – Kiểm toán", "Học viện Tài chính", "2015-09", "2019-06", ["GPA 3.5/4.0 · Bằng Giỏi"])],
        }),
        skills([
          ["Nghiệp vụ", ["Báo cáo tài chính VAS", "Quyết toán thuế", "Kiểm soát nội bộ", "Quản trị dòng tiền"]],
          ["Phần mềm", ["MISA AMIS", "FAST Accounting", "SAP FI", "Excel (Pivot, VBA)"]],
        ]),
        languages([["Tiếng Anh", "Đọc hiểu tài liệu tài chính", 3]]),
        newSection("certifications", {
          items: [
            newItem({ title: "Chứng chỉ Kế toán trưởng", subtitle: "Học viện Tài chính", end: "2023-05" }),
            newItem({ title: "ACCA – Hoàn thành cấp độ Applied Knowledge", subtitle: "ACCA", end: "2024-02" }),
          ],
        }),
      ],
    }),
  },
  {
    id: "banking",
    label: "Chuyên viên Ngân hàng (RM)",
    group: "Tài chính & Kế toán",
    build: () => ({
      title: "CV Ngân hàng",
      profile: profile({
        fullName: "Phạm Quốc Trung",
        headline: "Chuyên viên Quan hệ Khách hàng Doanh nghiệp",
        email: "quoctrung.bank@email.com",
        phone: "0932 667 788",
        location: "TP. Hồ Chí Minh",
        linkedin: "linkedin.com/in/quoctrung-rm",
      }),
      sections: [
        newSection("summary", {
          text: "Chuyên viên Quan hệ Khách hàng Doanh nghiệp (SME) với 4 năm kinh nghiệm thẩm định tín dụng, cấu trúc gói tài trợ vốn lưu động và phát triển danh mục huy động. Quản lý dư nợ trên 320 tỷ đồng với tỷ lệ nợ xấu duy trì 0%.",
        }),
        newSection("experience", {
          items: [
            job("Chuyên viên QHKH Doanh nghiệp (RM SME)", "Ngân hàng TMCP Á Châu (ACB)", "2022-01", "", [
              "Quản lý danh mục 45 khách hàng doanh nghiệp với tổng dư nợ tín dụng đạt 320 tỷ đồng.",
              "Tăng trưởng huy động CASA thêm 68 tỷ đồng trong năm 2024, vượt 125% kế hoạch chi nhánh.",
              "Thẩm định báo cáo tài chính, phương án kinh doanh và đề xuất cấp tín dụng an toàn, nợ xấu 0%.",
            ], { location: "TP. Hồ Chí Minh", tags: ["Thẩm định tín dụng", "Tài trợ thương mại", "Phân tích BCTC"] }),
            job("Chuyên viên QHKH Cá nhân", "Ngân hàng TMCP Kỹ Thương (Techcombank)", "2020-06", "2021-12", [
              "Tư vấn giải pháp vay mua nhà, thẻ tín dụng và bảo hiểm cho nhóm khách hàng ưu tiên.",
              "Đạt danh hiệu Chuyên viên xuất sắc quý III & IV năm 2021.",
            ], { location: "TP. Hồ Chí Minh" }),
          ],
        }),
        newSection("education", {
          items: [job("Cử nhân Tài chính – Ngân hàng", "Đại học Ngân hàng TP.HCM", "2016-09", "2020-06", ["GPA 3.45/4.0"])],
        }),
        skills([
          ["Chuyên môn", ["Thẩm định tín dụng", "Phân tích báo cáo tài chính", "Tài trợ thương mại (L/C)", "Quản trị rủi ro"]],
          ["Kỹ năng mềm", ["Tư vấn giải pháp", "Đàm phán", "Chăm sóc khách hàng VIP"]],
        ]),
        languages([["Tiếng Anh", "IELTS 6.5", 4]]),
      ],
    }),
  },
  {
    id: "hr",
    label: "Chuyên viên Nhân sự (HR)",
    group: "Nhân sự & Hành chính",
    build: () => ({
      title: "CV Nhân sự",
      profile: profile({
        fullName: "Trịnh Khánh Huyền",
        headline: "Chuyên viên Nhân sự Tổng hợp (HR Generalist)",
        email: "khanhhuyen.hr@email.com",
        phone: "0968 334 455",
        location: "Hà Nội",
        linkedin: "linkedin.com/in/khanhhuyen-hr",
      }),
      sections: [
        newSection("summary", {
          text: "Chuyên viên Nhân sự với 4 năm kinh nghiệm về tuyển dụng, C&B và gắn kết nhân viên trong tổ chức 300+ nhân sự. Thành thạo luật Lao động, tối ưu quy trình tuyển dụng rút ngắn thời gian tuyển 30% và giữ tỷ lệ nghỉ việc dưới 8%/năm.",
        }),
        newSection("experience", {
          items: [
            job("Chuyên viên Nhân sự Tổng hợp", "Công ty Bán lẻ Hoàng Hà", "2022-04", "", [
              "Phụ trách tuyển dụng trung bình 18 vị trí/tháng cho khối văn phòng và cửa hàng, tỷ lệ thử việc đạt 88%.",
              "Quản lý chấm công, tính lương, BHXH và thuế TNCN cho 320 nhân sự chính xác 100% đúng kỳ hạn.",
              "Triển khai chương trình định hướng nhân viên mới giúp tăng mức độ hài lòng từ 76% lên 92%.",
            ], { location: "Hà Nội", tags: ["Tuyển dụng", "C&B", "Luật Lao động", "Base HRM"] }),
            job("Chuyên viên Tuyển dụng", "Công ty Dịch vụ Nhân sự Anphabe", "2020-08", "2022-03", [
              "Xây dựng nguồn ứng viên đa kênh cho 15 khách hàng doanh nghiệp thuộc ngành FMCG và bán lẻ.",
              "Hoàn thành 95% vị trí được giao trong vòng 25 ngày làm việc.",
            ], { location: "Hà Nội" }),
          ],
        }),
        newSection("education", {
          items: [job("Cử nhân Quản trị Nhân lực", "Đại học Kinh tế Quốc dân", "2016-09", "2020-06", ["Bằng Giỏi"])],
        }),
        skills([
          ["Nhân sự", ["Tuyển dụng đa kênh", "Tính lương & Phúc lợi (C&B)", "Luật Lao động & BHXH", "Đánh giá KPI/OKR"]],
          ["Công cụ", ["Base HRM", "1Office", "Excel nâng cao", "LinkedIn Recruiter"]],
        ]),
        languages([["Tiếng Anh", "TOEIC 800", 4]]),
        newSection("certifications", {
          items: [newItem({ title: "Chứng chỉ Quản trị Nhân sự Chuyên nghiệp (HRBP)", subtitle: "PACE", end: "2023-09" })],
        }),
      ],
    }),
  },
  {
    id: "medical",
    label: "Dược sĩ / Chuyên viên Y tế",
    group: "Y tế & Giáo dục",
    build: () => ({
      title: "CV Y tế – Dược",
      profile: profile({
        fullName: "BS. DS. Nguyễn Thảo Vy",
        headline: "Dược sĩ Lâm sàng · Quản lý Nhà thuốc",
        email: "thaovy.pharma@email.com",
        phone: "0909 554 433",
        location: "TP. Hồ Chí Minh",
      }),
      sections: [
        newSection("summary", {
          text: "Dược sĩ Đại học với 4 năm kinh nghiệm tư vấn sử dụng thuốc an toàn, kiểm soát tương tác thuốc và vận hành chuỗi nhà thuốc đạt chuẩn GPP. Chú trọng đạo đức nghề nghiệp, đào tạo chuyên môn đội ngũ và nâng cao trải nghiệm người bệnh.",
        }),
        newSection("experience", {
          items: [
            job("Dược sĩ Phụ trách Chuyên môn", "Hệ thống Nhà thuốc Long Châu", "2022-02", "", [
              "Quản lý chuyên môn cho 3 nhà thuốc đạt chuẩn GPP với hơn 450 lượt bệnh nhân tư vấn mỗi ngày.",
              "Đào tạo định kỳ kiến thức bệnh học và tương tác thuốc cho 14 dược sĩ bán hàng.",
              "Kiểm soát tồn kho và hạn dùng thuốc chặt chẽ, giảm tỷ lệ hủy hàng xuống dưới 0,3%.",
            ], { location: "TP. Hồ Chí Minh", tags: ["Dược lâm sàng", "Chuẩn GPP", "Tư vấn bệnh nhân"] }),
            job("Dược sĩ Lâm sàng", "Bệnh viện Đa khoa Tâm Anh", "2020-08", "2022-01", [
              "Rà soát trung bình 120 đơn thuốc nội trú mỗi tuần, phối hợp bác sĩ điều chỉnh liều an toàn.",
              "Tham gia xây dựng tài liệu hướng dẫn sử dụng kháng sinh hợp lý tại khoa Nội tổng hợp.",
            ], { location: "TP. Hồ Chí Minh" }),
          ],
        }),
        newSection("education", {
          items: [job("Dược sĩ Đại học", "Đại học Y Dược TP. Hồ Chí Minh", "2015-09", "2020-06", ["GPA 3.4/4.0 · Khóa luận xuất sắc"])],
        }),
        skills([
          ["Chuyên môn", ["Dược lâm sàng", "Tư vấn sử dụng thuốc", "Quản lý chuẩn GPP/GDP", "Cảnh giác dược"]],
          ["Quản lý", ["Đào tạo nhân sự", "Quản lý kho dược", "Chăm sóc khách hàng"]],
        ]),
        languages([["Tiếng Anh", "Đọc hiểu y văn & IELTS 6.5", 4]]),
        newSection("certifications", {
          items: [
            newItem({ title: "Chứng chỉ Hành nghề Dược", subtitle: "Sở Y tế TP.HCM", end: "2021-10" }),
            newItem({ title: "Đào tạo liên tục Dược lâm sàng (CME)", subtitle: "Đại học Y Dược TP.HCM", end: "2024-03" }),
          ],
        }),
      ],
    }),
  },
  {
    id: "teacher",
    label: "Giáo viên / Giảng viên",
    group: "Y tế & Giáo dục",
    build: () => ({
      title: "CV Giáo dục",
      profile: profile({
        fullName: "Đặng Minh Thư",
        headline: "Giáo viên Tiếng Anh & Luyện thi IELTS",
        email: "minhthu.edu@email.com",
        phone: "0983 221 100",
        location: "Hà Nội",
        linkedin: "linkedin.com/in/minhthu-ielts",
      }),
      sections: [
        newSection("summary", {
          text: "Giáo viên Tiếng Anh với 5 năm kinh nghiệm giảng dạy giao tiếp và luyện thi IELTS (IELTS 8.5, chứng chỉ TESOL). Đã đồng hành cùng hơn 600 học viên, trong đó 85% đạt hoặc vượt mục tiêu đầu ra ngay lần thi đầu tiên.",
        }),
        newSection("experience", {
          items: [
            job("Giáo viên Chính & Điều phối Học thuật", "Hệ thống Anh ngữ ILA Việt Nam", "2021-09", "", [
              "Giảng dạy các lớp IELTS 6.0–7.5+ với tỷ lệ học viên đạt mục tiêu đầu ra 87%.",
              "Biên soạn giáo trình bổ trợ kỹ năng Writing & Speaking cho hơn 1.200 học viên toàn trung tâm.",
              "Đào tạo và dự giờ hỗ trợ 8 giáo viên mới theo tiêu chuẩn giảng dạy lấy học viên làm trung tâm.",
            ], { location: "Hà Nội", tags: ["IELTS", "Thiết kế giáo án", "Đào tạo giáo viên"] }),
            job("Giáo viên Tiếng Anh", "Trung tâm Ngoại ngữ Apollo", "2019-07", "2021-08", [
              "Phụ trách 12 lớp học sinh THCS & THPT, điểm đánh giá hài lòng của phụ huynh đạt 4,9/5.",
            ], { location: "Hà Nội" }),
          ],
        }),
        newSection("education", {
          items: [job("Cử nhân Sư phạm Tiếng Anh", "Đại học Ngoại ngữ – ĐHQG Hà Nội", "2015-09", "2019-06", ["Tốt nghiệp loại Giỏi"])],
        }),
        skills([
          ["Giảng dạy", ["Luyện thi IELTS", "Thiết kế chương trình học", "Quản lý lớp học", "Đánh giá năng lực"]],
          ["Công cụ", ["Google Classroom", "Canva giáo dục", "Quizizz", "ClassIn"]],
        ]),
        languages([["Tiếng Anh", "IELTS 8.5 (C2)", 5]]),
        newSection("certifications", {
          items: [newItem({ title: "Chứng chỉ Giảng dạy Quốc tế TESOL 120h", subtitle: "Arizona State University", end: "2020-04" })],
        }),
      ],
    }),
  },
  {
    id: "legal",
    label: "Chuyên viên Pháp chế",
    group: "Pháp lý & Vận hành",
    build: () => ({
      title: "CV Pháp chế",
      profile: profile({
        fullName: "Võ Hoàng Minh",
        headline: "Chuyên viên Pháp chế Doanh nghiệp",
        email: "hoangminh.legal@email.com",
        phone: "0918 990 011",
        location: "TP. Hồ Chí Minh",
        linkedin: "linkedin.com/in/hoangminh-legal",
      }),
      sections: [
        newSection("summary", {
          text: "Chuyên viên Pháp chế với 4 năm kinh nghiệm rà soát hợp đồng thương mại, tư vấn tuân thủ pháp luật doanh nghiệp và bảo hộ sở hữu trí tuệ. Có tư duy thực tiễn giúp cân bằng giữa quản trị rủi ro pháp lý và tốc độ kinh doanh.",
        }),
        newSection("experience", {
          items: [
            job("Chuyên viên Pháp chế", "Tập đoàn Bán lẻ & Bất động sản Hưng Thịnh", "2022-03", "", [
              "Soạn thảo và rà soát hơn 350 hợp đồng thuê mặt bằng, cung ứng dịch vụ và hợp tác đầu tư.",
              "Chuẩn hóa bộ hợp đồng mẫu song ngữ giúp rút ngắn 40% thời gian phê duyệt giao dịch.",
              "Phối hợp xử lý thành công 12 vụ việc tranh chấp thương mại thông qua hòa giải, không phát sinh kiện tụng.",
            ], { location: "TP. Hồ Chí Minh", tags: ["Hợp đồng thương mại", "Luật Doanh nghiệp", "Sở hữu trí tuệ"] }),
            job("Trợ lý Luật sư", "Công ty Luật TNHH VILAF", "2020-07", "2022-02", [
              "Nghiên cứu pháp lý, thực hiện thẩm định pháp lý (Legal Due Diligence) cho 6 thương vụ M&A.",
              "Thực hiện thủ tục đăng ký doanh nghiệp, giấy phép đầu tư (IRC/ERC) cho khách hàng FDI.",
            ], { location: "TP. Hồ Chí Minh" }),
          ],
        }),
        newSection("education", {
          items: [
            job("Cử nhân Luật Thương mại Quốc tế", "Đại học Luật TP. Hồ Chí Minh", "2016-09", "2020-06", ["GPA 3.4/4.0"]),
          ],
        }),
        skills([
          ["Pháp lý", ["Rà soát hợp đồng song ngữ", "Luật Doanh nghiệp & Đầu tư", "Luật Lao động", "Quản trị tuân thủ"]],
        ]),
        languages([["Tiếng Anh", "Tiếng Anh pháp lý (IELTS 7.5)", 5]]),
        newSection("certifications", {
          items: [newItem({ title: "Chứng chỉ Đào tạo Nghề Luật sư", subtitle: "Học viện Tư pháp", end: "2022-11" })],
        }),
      ],
    }),
  },
  {
    id: "logistics",
    label: "Xuất nhập khẩu / Logistics",
    group: "Pháp lý & Vận hành",
    build: () => ({
      title: "CV Xuất nhập khẩu",
      profile: profile({
        fullName: "Bùi Thanh Tùng",
        headline: "Chuyên viên Xuất nhập khẩu & Chuỗi cung ứng",
        email: "thanhtung.log@email.com",
        phone: "0904 887 766",
        location: "Hải Phòng",
        linkedin: "linkedin.com/in/thanhtung-scm",
      }),
      sections: [
        newSection("summary", {
          text: "Chuyên viên Xuất nhập khẩu với 4 năm kinh nghiệm xử lý chứng từ đường biển/đường không, khai báo hải quan điện tử VNACCS và tối ưu chi phí vận tải quốc tế. Đảm bảo tỷ lệ giao hàng đúng hẹn 98,5% cho hơn 60 lô hàng mỗi tháng.",
        }),
        newSection("experience", {
          items: [
            job("Chuyên viên Xuất nhập khẩu", "Công ty TNHH Sản xuất Linh kiện Việt Nhật", "2022-01", "", [
              "Điều phối 65+ lô hàng xuất nhập khẩu/tháng tuyến Việt Nam – Nhật Bản, Châu Âu theo điều kiện Incoterms 2020.",
              "Đàm phán giá cước với 6 hãng tàu và forwarder, tiết kiệm 14% chi phí logistics (1,8 tỷ đồng/năm).",
              "Thực hiện khai báo hải quan VNACCS và xin chứng nhận xuất xứ (C/O form D, VJ, EUR.1) không phát sinh lưu bãi.",
            ], { location: "Hải Phòng", tags: ["Incoterms 2020", "VNACCS/ECUS", "Chứng từ L/C", "C/O"] }),
            job("Nhân viên Chứng từ (Docs)", "Công ty Giao nhận Vận tải Gemadept", "2020-07", "2021-12", [
              "Xử lý bộ chứng từ Bill of Lading, Packing List, Invoice cho hơn 40 khách hàng xuất khẩu.",
            ], { location: "Hải Phòng" }),
          ],
        }),
        newSection("education", {
          items: [job("Cử nhân Kinh tế Đối ngoại", "Đại học Ngoại thương", "2016-09", "2020-06", ["Bằng Giỏi"])],
        }),
        skills([
          ["Nghiệp vụ", ["Khai báo hải quan ECUS5", "Bộ chứng từ XNK & L/C", "Incoterms 2020", "Đàm phán cước vận tải"]],
          ["Phần mềm", ["SAP MM", "ECUS5-VNACCS", "Excel nâng cao"]],
        ]),
        languages([
          ["Tiếng Anh", "TOEIC 860", 4],
          ["Tiếng Trung", "HSK 4", 3],
        ]),
      ],
    }),
  },
  {
    id: "marketing",
    label: "Chuyên viên Marketing",
    group: "Kinh doanh & Marketing",
    build: () => ({
      title: "CV Marketing",
      profile: profile({
        fullName: "Vũ Hoàng Nam",
        headline: "Chuyên viên Digital Marketing",
        email: "hoangnam.mkt@email.com",
        phone: "0911 223 344",
        location: "TP. Hồ Chí Minh",
        linkedin: "linkedin.com/in/hoangnam",
      }),
      sections: [
        newSection("summary", {
          text: "Chuyên viên Digital Marketing với 4 năm kinh nghiệm trong thương mại điện tử và hàng tiêu dùng. Có thế mạnh về quảng cáo hiệu suất, tối ưu chuyển đổi và phân tích dữ liệu để đưa ra quyết định ngân sách hiệu quả.",
        }),
        newSection("experience", {
          items: [
            job("Performance Marketing Specialist", "Lazada Việt Nam", "2022-05", "", [
              "Quản lý ngân sách quảng cáo 3 tỷ đồng mỗi tháng, đạt ROAS trung bình 6,5.",
              "Tăng 32% doanh thu ngành hàng điện tử trong mùa khuyến mãi cuối năm.",
            ], { location: "TP. Hồ Chí Minh", tags: ["Google Ads", "Meta Ads", "GA4"] }),
            job("Content Marketing Executive", "Công ty Sữa Ánh Dương", "2020-08", "2022-04", [
              "Xây dựng nội dung cho fanpage 500.000 người theo dõi, tăng 45% tương tác.",
            ], { location: "TP. Hồ Chí Minh" }),
          ],
        }),
        newSection("education", {
          items: [job("Cử nhân Marketing", "Đại học Kinh tế TP.HCM", "2016-09", "2020-06", [])],
        }),
        skills([
          ["Marketing", ["Quảng cáo hiệu suất", "SEO", "Content", "Email Marketing"]],
          ["Công cụ", ["Google Ads", "Meta Ads", "GA4", "Looker Studio"]],
        ]),
        languages([["Tiếng Anh", "IELTS 6.5", 4]]),
        newSection("certifications", {
          items: [newItem({ title: "Google Ads Search Certification", subtitle: "Google", end: "2023-06" })],
        }),
      ],
    }),
  },
  {
    id: "designer",
    label: "Nhà thiết kế UI/UX",
    group: "Thiết kế & Sản phẩm",
    build: () => ({
      title: "CV UI/UX",
      profile: profile({
        fullName: "Đỗ Mai Linh",
        headline: "Product Designer",
        email: "mailinh.design@email.com",
        phone: "0976 889 900",
        location: "TP. Hồ Chí Minh",
        website: "behance.net/mailinh",
      }),
      sections: [
        newSection("summary", {
          text: "Product Designer với 4 năm kinh nghiệm thiết kế sản phẩm SaaS và ứng dụng di động. Kết hợp nghiên cứu người dùng với dữ liệu sản phẩm để tạo ra trải nghiệm đơn giản, nhất quán và giúp doanh nghiệp tăng trưởng.",
        }),
        newSection("experience", {
          items: [
            job("Product Designer", "Base.vn", "2022-04", "", [
              "Thiết kế lại luồng tạo quy trình làm việc, giảm 40% thời gian thiết lập ban đầu.",
              "Xây dựng hệ thống thiết kế với hơn 120 thành phần dùng chung cho 4 sản phẩm.",
            ], { location: "TP. Hồ Chí Minh", tags: ["Figma", "Design System"] }),
            job("UI Designer", "Agency Sao Bắc", "2020-07", "2022-03", [
              "Thực hiện giao diện cho 25 dự án website và ứng dụng của khách hàng doanh nghiệp.",
            ], { location: "TP. Hồ Chí Minh" }),
          ],
        }),
        newSection("projects", {
          items: [
            job("Ứng dụng đặt lịch khám bệnh", "Thiết kế chính", "2023-02", "2023-07", [
              "Phỏng vấn 20 người dùng, tăng 25% tỷ lệ đặt lịch thành công sau khi ra mắt.",
            ], { link: "behance.net/mailinh/clinic", current: false }),
          ],
        }),
        newSection("education", {
          items: [job("Cử nhân Thiết kế Đồ họa", "Đại học Kiến trúc TP.HCM", "2016-09", "2020-06", [])],
        }),
        skills([
          ["Thiết kế", ["UI Design", "UX Research", "Prototyping", "Design System"]],
          ["Công cụ", ["Figma", "Adobe Illustrator", "Maze", "Notion"]],
        ]),
        languages([
          ["Tiếng Anh", "Giao tiếp tốt", 4],
          ["Tiếng Nhật", "N3", 2],
        ]),
      ],
    }),
  },
  {
    id: "product",
    label: "Product Owner / BA",
    group: "Thiết kế & Sản phẩm",
    build: () => ({
      title: "CV Product",
      profile: profile({
        fullName: "Phạm Ngọc Anh",
        headline: "Product Owner",
        email: "ngocanh.po@email.com",
        phone: "0934 556 677",
        location: "Hà Nội",
        linkedin: "linkedin.com/in/ngocanh",
      }),
      sections: [
        newSection("summary", {
          text: "Product Owner với 5 năm kinh nghiệm trong lĩnh vực ngân hàng số. Có thế mạnh phân tích nghiệp vụ, nghiên cứu người dùng và điều phối đội phát triển theo Scrum để đưa sản phẩm ra thị trường nhanh và đo lường được hiệu quả.",
        }),
        newSection("experience", {
          items: [
            job("Product Owner", "Ngân hàng Techcombank", "2021-08", "", [
              "Ra mắt tính năng thanh toán hóa đơn tự động, đạt 1,2 triệu người dùng sau 6 tháng.",
              "Tăng 18% tỷ lệ hoàn tất mở tài khoản trực tuyến nhờ tối ưu hành trình người dùng.",
              "Điều phối 2 đội phát triển gồm 14 thành viên theo quy trình Scrum.",
            ], { location: "Hà Nội" }),
            job("Business Analyst", "KMS Technology", "2019-03", "2021-07", [
              "Phân tích và viết hơn 300 user story cho khách hàng lĩnh vực y tế tại Mỹ.",
              "Chuẩn hóa tài liệu nghiệp vụ, giảm 30% yêu cầu chỉnh sửa trong giai đoạn kiểm thử.",
            ], { location: "TP. Hồ Chí Minh" }),
          ],
        }),
        newSection("education", {
          items: [job("Cử nhân Hệ thống Thông tin Quản lý", "Đại học Kinh tế Quốc dân", "2015-09", "2019-06", [])],
        }),
        skills([
          ["Nghiệp vụ", ["Phân tích yêu cầu", "User Story", "BPMN", "Nghiên cứu người dùng"]],
          ["Công cụ", ["Jira", "Confluence", "Figma", "SQL"]],
        ]),
        languages([["Tiếng Anh", "Thành thạo", 4]]),
        newSection("certifications", {
          items: [newItem({ title: "Professional Scrum Product Owner I", subtitle: "Scrum.org", end: "2022-02" })],
        }),
      ],
    }),
  },
  {
    id: "backend",
    label: "Lập trình viên Backend",
    group: "Công nghệ",
    build: () => ({
      title: "CV Backend",
      profile: profile({
        fullName: "Nguyễn Minh Khoa",
        headline: "Kỹ sư Backend",
        email: "minhkhoa@email.com",
        phone: "0912 345 678",
        location: "TP. Hồ Chí Minh",
        github: "github.com/minhkhoa",
        linkedin: "linkedin.com/in/minhkhoa",
      }),
      sections: [
        newSection("summary", {
          text: "Kỹ sư Backend với 4 năm kinh nghiệm xây dựng hệ thống thanh toán và thương mại điện tử quy mô lớn. Thành thạo Node.js, Go và PostgreSQL, chú trọng hiệu năng, độ ổn định và chất lượng mã nguồn. Mong muốn đóng góp cho sản phẩm có hàng triệu người dùng.",
        }),
        newSection("experience", {
          items: [
            job("Senior Backend Engineer", "Công ty Công nghệ Tiki", "2022-03", "", [
              "Thiết kế lại dịch vụ đơn hàng theo kiến trúc hướng sự kiện, giảm 45% thời gian xử lý.",
              "Tối ưu truy vấn và chỉ mục PostgreSQL, giảm 60% tải cơ sở dữ liệu giờ cao điểm.",
              "Hướng dẫn 3 kỹ sư mới và xây dựng quy trình review mã nguồn cho nhóm 8 người.",
            ], { location: "TP. Hồ Chí Minh", tags: ["Node.js", "Go", "Kafka", "PostgreSQL"] }),
            job("Backend Developer", "FPT Software", "2020-07", "2022-02", [
              "Phát triển hơn 20 API cho hệ thống bảo hiểm phục vụ 200.000 khách hàng.",
              "Viết kiểm thử tự động, nâng độ bao phủ mã từ 35% lên 80%.",
            ], { location: "Hà Nội", tags: ["Java", "Spring Boot", "MySQL"] }),
          ],
        }),
        newSection("projects", {
          items: [
            job("Nền tảng thông báo thời gian thực", "Người phát triển chính", "2023-01", "2023-06", [
              "Xử lý ổn định 50.000 kết nối đồng thời với độ trễ dưới 100ms.",
            ], { link: "github.com/minhkhoa/notify", tags: ["Go", "Redis", "WebSocket"], current: false }),
          ],
        }),
        newSection("education", {
          items: [
            job("Kỹ sư Khoa học Máy tính", "Đại học Bách khoa TP.HCM", "2016-09", "2020-06", ["GPA 3.4/4.0"]),
          ],
        }),
        skills([
          ["Ngôn ngữ", ["Go", "TypeScript", "Java", "SQL"]],
          ["Nền tảng", ["Node.js", "Spring Boot", "Kafka", "Redis"]],
          ["Hạ tầng", ["Docker", "Kubernetes", "AWS", "CI/CD"]],
        ]),
        languages([["Tiếng Anh", "IELTS 7.0", 4]]),
        newSection("certifications", {
          items: [newItem({ title: "AWS Certified Developer – Associate", subtitle: "Amazon Web Services", end: "2023-08" })],
        }),
      ],
    }),
  },
  {
    id: "frontend",
    label: "Lập trình viên Frontend",
    group: "Công nghệ",
    build: () => ({
      title: "CV Frontend",
      profile: profile({
        fullName: "Trần Thu Hà",
        headline: "Lập trình viên Frontend",
        email: "thuha.dev@email.com",
        phone: "0987 654 321",
        location: "Hà Nội",
        github: "github.com/thuha",
        website: "thuha.dev",
      }),
      sections: [
        newSection("summary", {
          text: "Lập trình viên Frontend với 3 năm kinh nghiệm phát triển ứng dụng web quy mô lớn bằng React và Next.js. Có thế mạnh về tối ưu hiệu năng, khả năng truy cập và xây dựng hệ thống thành phần giao diện dùng chung cho nhiều đội sản phẩm.",
        }),
        newSection("experience", {
          items: [
            job("Frontend Engineer", "Shopee Việt Nam", "2023-02", "", [
              "Tối ưu tốc độ tải trang thanh toán, cải thiện chỉ số LCP từ 3,8 giây xuống 1,9 giây.",
              "Xây dựng 40+ thành phần giao diện dùng chung cho 5 đội sản phẩm.",
              "Phối hợp với đội thiết kế chuẩn hóa hệ thống thiết kế trên Figma và mã nguồn.",
            ], { location: "Hà Nội", tags: ["React", "TypeScript", "Next.js"] }),
            job("Web Developer", "VNG Corporation", "2021-06", "2023-01", [
              "Phát triển trang sự kiện game thu hút hơn 1 triệu lượt truy cập mỗi tháng.",
              "Áp dụng kiểm thử tự động giảm 50% lỗi giao diện trước khi phát hành.",
            ], { location: "TP. Hồ Chí Minh", tags: ["Vue", "SCSS", "Jest"] }),
          ],
        }),
        newSection("projects", {
          items: [
            job("Thư viện giao diện mã nguồn mở", "Tác giả", "2022-05", "2023-03", [
              "Đạt hơn 1.200 sao trên GitHub và được 30 dự án sử dụng.",
            ], { link: "github.com/thuha/ui-kit", tags: ["React", "Storybook"], current: false }),
          ],
        }),
        newSection("education", {
          items: [job("Cử nhân Công nghệ Thông tin", "Đại học Công nghệ – ĐHQG Hà Nội", "2017-09", "2021-06", ["Tốt nghiệp loại Giỏi"])],
        }),
        skills([
          ["Ngôn ngữ", ["TypeScript", "JavaScript", "HTML", "CSS"]],
          ["Framework", ["React", "Next.js", "Vue", "Tailwind CSS"]],
          ["Công cụ", ["Figma", "Jest", "Playwright", "Git"]],
        ]),
        languages([["Tiếng Anh", "TOEIC 850", 4]]),
      ],
    }),
  },
  {
    id: "data",
    label: "Kỹ sư Dữ liệu & AI",
    group: "Công nghệ",
    build: () => ({
      title: "CV Dữ liệu & AI",
      profile: profile({
        fullName: "Lê Quang Huy",
        headline: "Kỹ sư Dữ liệu & Học máy",
        email: "quanghuy.data@email.com",
        phone: "0903 112 233",
        location: "TP. Hồ Chí Minh",
        github: "github.com/quanghuy",
        linkedin: "linkedin.com/in/quanghuy",
      }),
      sections: [
        newSection("summary", {
          text: "Kỹ sư dữ liệu với 4 năm kinh nghiệm xây dựng đường ống dữ liệu và mô hình học máy cho lĩnh vực tài chính. Thành thạo Python, Spark và SQL, có kinh nghiệm đưa mô hình vào vận hành thực tế với hàng triệu giao dịch mỗi ngày.",
        }),
        newSection("experience", {
          items: [
            job("Data Engineer", "Ví điện tử MoMo", "2022-01", "", [
              "Xây dựng đường ống dữ liệu xử lý 30 triệu giao dịch mỗi ngày với độ trễ dưới 5 phút.",
              "Phát triển mô hình phát hiện gian lận, giảm 35% tổn thất so với hệ thống quy tắc cũ.",
            ], { location: "TP. Hồ Chí Minh", tags: ["Python", "Spark", "Airflow", "BigQuery"] }),
            job("Machine Learning Engineer", "Viettel AI", "2020-06", "2021-12", [
              "Huấn luyện mô hình nhận dạng tiếng nói tiếng Việt đạt độ chính xác 94%.",
              "Tối ưu hạ tầng suy luận, giảm 40% chi phí máy chủ GPU.",
            ], { location: "Hà Nội", tags: ["PyTorch", "Docker"] }),
          ],
        }),
        newSection("education", {
          items: [job("Thạc sĩ Khoa học Dữ liệu", "Đại học Khoa học Tự nhiên TP.HCM", "2018-09", "2020-06", ["Luận văn: Dự báo rủi ro tín dụng bằng học sâu"])],
        }),
        skills([
          ["Ngôn ngữ", ["Python", "SQL", "Scala"]],
          ["Dữ liệu", ["Spark", "Airflow", "dbt", "BigQuery"]],
          ["Học máy", ["PyTorch", "scikit-learn", "MLflow"]],
        ]),
        languages([["Tiếng Anh", "IELTS 7.5", 5]]),
        newSection("certifications", {
          items: [newItem({ title: "Google Professional Data Engineer", subtitle: "Google Cloud", end: "2023-04" })],
        }),
      ],
    }),
  },
  {
    id: "fresher-biz",
    label: "Sinh viên Kinh tế / Marketing",
    group: "Mới tốt nghiệp",
    build: () => ({
      title: "CV Thực tập Kinh tế",
      profile: profile({
        fullName: "Nguyễn Phương Thảo",
        headline: "Thực tập sinh Marketing & Kinh doanh",
        email: "phuongthao.kt@email.com",
        phone: "0899 334 455",
        location: "TP. Hồ Chí Minh",
        linkedin: "linkedin.com/in/phuongthao-mkt",
      }),
      sections: [
        newSection("summary", {
          text: "Sinh viên năm cuối ngành Quản trị Marketing với nền tảng vững về nghiên cứu thị trường, sáng tạo nội dung và tổ chức sự kiện sinh viên quy mô 1.000+ người. Mong muốn tìm cơ hội thực tập để đóng góp thực tế và phát triển chuyên sâu trong ngành FMCG.",
        }),
        newSection("education", {
          items: [
            job("Cử nhân Marketing", "Đại học Kinh tế TP.HCM (UEH)", "2021-09", "", [
              "GPA 3.7/4.0 · Học bổng khuyến khích học tập 5 học kỳ",
              "Top 5 cuộc thi Marketing Arena 2024",
            ]),
          ],
        }),
        newSection("activities", {
          items: [
            job("Trưởng ban Truyền thông", "CLB Marketing Margroup UEH", "2022-09", "2024-06", [
              "Quản lý đội ngũ 18 cộng tác viên, triển khai chiến dịch đạt 450.000 lượt tiếp cận tự nhiên.",
              "Gọi tài trợ thành công 120 triệu đồng cho cuộc thi thường niên của câu lạc bộ.",
            ], { current: false }),
          ],
        }),
        newSection("projects", {
          items: [
            job("Kế hoạch ra mắt đồ uống thảo mộc", "Trưởng nhóm (5 thành viên)", "2024-02", "2024-05", [
              "Khảo sát 350 người tiêu dùng trẻ, xây dựng chiến lược kênh số và kế hoạch ngân sách 6 tháng.",
            ], { tags: ["Nghiên cứu thị trường", "Social Media", "Canva"], current: false }),
          ],
        }),
        skills([
          ["Chuyên môn", ["Lập kế hoạch nội dung", "Nghiên cứu thị trường", "Tổ chức sự kiện", "Thuyết trình"]],
          ["Công cụ", ["Canva", "CapCut", "Google Analytics", "Excel"]],
        ]),
        languages([["Tiếng Anh", "IELTS 7.0", 4]]),
      ],
    }),
  },
  {
    id: "fresher",
    label: "Sinh viên / Thực tập sinh IT",
    group: "Mới tốt nghiệp",
    build: () => ({
      title: "CV Thực tập IT",
      profile: profile({
        fullName: "Hoàng Gia Bảo",
        headline: "Thực tập sinh Lập trình Web",
        email: "giabao.it@email.com",
        phone: "0868 112 233",
        location: "Đà Nẵng",
        github: "github.com/giabao",
      }),
      sections: [
        newSection("summary", {
          text: "Sinh viên năm cuối ngành Công nghệ Thông tin, yêu thích phát triển web và đã hoàn thành nhiều dự án thực tế cùng nhóm. Mong muốn được thực tập tại môi trường chuyên nghiệp để học hỏi quy trình phát triển phần mềm và đóng góp sản phẩm có giá trị.",
        }),
        newSection("education", {
          items: [
            job("Kỹ sư Công nghệ Thông tin", "Đại học Bách khoa – Đại học Đà Nẵng", "2021-09", "", [
              "GPA 3.6/4.0",
              "Học bổng khuyến khích học tập 4 học kỳ liên tiếp",
            ]),
          ],
        }),
        newSection("projects", {
          items: [
            job("Website quản lý thư viện", "Trưởng nhóm (4 thành viên)", "2024-02", "2024-06", [
              "Xây dựng hệ thống mượn trả sách cho 1.500 sinh viên của khoa.",
            ], { link: "github.com/giabao/library", tags: ["React", "Node.js", "MongoDB"], current: false }),
            job("Ứng dụng ghi chú cá nhân", "Phát triển độc lập", "2023-09", "2023-12", [
              "Hỗ trợ đồng bộ dữ liệu ngoại tuyến và đạt điểm Lighthouse 95.",
            ], { tags: ["Next.js", "Firebase"], current: false }),
          ],
        }),
        newSection("activities", {
          items: [
            job("Phó chủ nhiệm", "CLB Lập trình DUT", "2022-09", "2024-06", [
              "Tổ chức 6 buổi chia sẻ kỹ thuật với hơn 300 sinh viên tham gia.",
            ], { current: false }),
          ],
        }),
        skills([
          ["Lập trình", ["JavaScript", "TypeScript", "Java", "SQL"]],
          ["Công nghệ", ["React", "Node.js", "Git", "Docker"]],
        ]),
        languages([["Tiếng Anh", "TOEIC 750", 3]]),
        newSection("certifications", {
          items: [newItem({ title: "Responsive Web Design", subtitle: "freeCodeCamp", end: "2023-05" })],
        }),
      ],
    }),
  },
];

export function sampleRole(id: string) {
  return SAMPLE_ROLES.find((r) => r.id === id) || SAMPLE_ROLES[0];
}

export function sampleDocument(base: CvDocument, roleId = "backend"): CvDocument {
  const built = sampleRole(roleId).build();
  return { ...structuredClone(base), profile: built.profile, sections: built.sections };
}

export function applySample(base: CvDocument, roleId: string): CvDocument {
  const built = sampleRole(roleId).build();
  const doc = structuredClone(base);
  const keep = base.profile;
  doc.profile = {
    ...built.profile,
    ...Object.fromEntries(
      Object.entries(keep).filter(([, value]) => typeof value === "string" && value.trim()),
    ),
  } as CvProfile;
  doc.sections = built.sections;
  return doc;
}
