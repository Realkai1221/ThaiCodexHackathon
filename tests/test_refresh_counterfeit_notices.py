import unittest

from tools.refresh_counterfeit_notices import ORIGIN, publications, report


def page(total, paths):
    headers = ("ลำดับ", "ชื่อเรื่อง", "กลุ่มเนื้อหา", "หมวดหมู่", "วันที่เผยแพร่", "")
    rows = "".join(
        f'<tr><td>1</td><td>ยาปลอม {name}</td><td>ประกาศแจ้งเตือน</td><td>ยา</td>'
        f'<td>02 ก.ค. 69</td><td><a href="/notification/{name}/">LINK</a></td></tr>'
        for name in paths
    )
    return (f'<div class="search-content"><h3><span>ผลลัพธ์การค้นหา {total} รายการ</span></h3>'
            '<table><thead><tr>' + "".join(f"<th>{h}</th>" for h in headers) +
            '</tr></thead><tbody>' + rows + '</tbody></table></div>')


class RefreshTest(unittest.TestCase):
    def test_pages_and_groups_preserving_formulations(self):
        results = {1: page(3, ["one", "two"]), 2: page(3, ["bravecto"])}
        indexed = publications(results.__getitem__)
        one = ORIGIN + "/notification/one"
        reviewed = [{"url": one + "/", "date": "2026-07-01", "titleTh": "เดิม", "lots": ["LOT1"]},
                    {"url": one, "date": "2026-07-01", "titleTh": "เดิม", "lots": ["LOT2"]},
                    {"url": ORIGIN + "/notification/removed", "date": "2026-07-02"}]
        lines = "\n".join(report(reviewed, indexed))
        self.assertIn("Reviewed human publications found: 1 of 2", lines)
        self.assertIn("veterinary publications: 1", lines)
        self.assertIn("DATE CHANGED 2026-07-01 -> 2026-07-02", lines)
        self.assertIn("TITLE CHANGED", lines)
        self.assertIn("NEW (review scope and lots)", lines)
        self.assertIn("ABSENT FROM INDEX", lines)
        self.assertEqual([r["lots"] for r in reviewed[:2]], [["LOT1"], ["LOT2"]])

    def test_unreadable_incomplete_or_unstable_results_fail_the_comparison(self):
        for results in (["<html>maintenance</html>"],
                        [page(2, ["one"]), page(2, [])],
                        [page(2, ["one"]), page(2, ["one"])],
                        [page(2, ["one"]), page(3, ["two"])],
                        [page(0, []).replace("วันที่เผยแพร่", "unexpected heading")]):
            with self.subTest(results=results), self.assertRaises(ValueError):
                publications(lambda number: results[number - 1])
        self.assertEqual(publications(lambda number: page(0, [])), {})


if __name__ == "__main__":
    unittest.main()
