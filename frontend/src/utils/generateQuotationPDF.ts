import jsPDF from 'jspdf'
import cirrusLogoUrl from '../assets/CirrusLogo.png'
import {
	type ExternalGroup,
	type ExternalPart,
	type ShippingRule,
} from './externalPartsAllocation'
import {
	buildQuotationRows,
	computeQuotationTotals,
	type PdfRow,
} from './quotationRows'
import { calculateEstimatedDelivery } from '../utils/estimatedDelivery'
import { api } from '../services/api'
import { formatQtyDisplay } from './money'

import {
	PDF_LAYOUT,
	CTL_MARKUP,
	CTL_ITEM_DEFS,
	computeCtlTotal,
	EXTRA_TEL_NUMBERS,
	type CtlItemKey,
} from './quotationPdfConfig'
import { getQuotationJobName } from './quotationJobName'

// Re-export CTL stuff so existing imports still work
export { CTL_MARKUP, CTL_ITEM_DEFS, computeCtlTotal }
export type { CtlItemKey }

export type { ExternalGroup, ExternalPart }

export type CtlItem = {
	label: string
	price: number
	total: number
	note?: string
}

export type QuotationData = {
	// [Companies -> core migration, claude_prompt.txt] Replaces
	// `companyCode: 'CA'|'CM'|'CS'` -- the generator now fetches the real
	// company record (and its bank accounts) from GET /companies/:id by
	// this id, instead of looking up a hardcoded BANKS[companyCode] entry.
	companyId: string
	issuerName?: string
	quotationNo: string
	quotationDate: string
	clientId?: string
	customerName: string
	projectName?: string | null
	vesselName: string
	projectId?: string
	jobDescription: string
	validUntil: string
	// Optional: the save payload intentionally omits status (the backend
	// decides it), and this PDF generator never reads it.
	status?: string
	items: any[]
	externalGroups: any[]
	ctlItems: any[]
	ctlState: any
	discountPercent: number
	note: string
	// claude_prompt.txt ("shipping price rule B"): this generator recomputes
	// its own rows/totals internally (below) rather than trusting
	// `totals.shippingTotal` -- it needs the rule for that recompute. Not
	// part of the save payload (see App.tsx's exportPDF).
	shippingRule: ShippingRule
	totals: {
		subtotal: number
		discountAmount: number
		shippingTotal: number
		importTaxTotal: number
		ctlTotal: number
		totalExcVat: number
		vat: number
		totalDue: number
	}
}

// ============================================================
// HELPERS
// ============================================================

const formatMoney = (value: number) =>
	value.toLocaleString('en-US', {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})

// claude_prompt.txt ("CHANGE 2: Thousands separators"): formatMoney above
// already has commas (toLocaleString does that on its own) -- the only
// number in this file's item tables that was missing them is the Qty
// column, which used a bare `String(qty)` with no formatting at all.
// formatQtyDisplay (./money.ts) is the shared helper for that, reused
// here rather than duplicated.
const formatQty = formatQtyDisplay

const formatDate = (value: string) => {
	if (!value) return '-'

	const date = new Date(`${value}T00:00:00`)

	return date.toLocaleDateString('en-GB', {
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
	})
}

const loadImageAsDataUrl = (url: string): Promise<string> =>
	fetch(url)
		.then((response) => response.blob())
		.then(
			(blob) =>
				new Promise<string>((resolve, reject) => {
					const reader = new FileReader()

					reader.onloadend = () => resolve(reader.result as string)
					reader.onerror = reject
					reader.readAsDataURL(blob)
				})
		)

// claude_prompt.txt ("add two phone numbers to the Tel line for every
// company"), Change 2, step 3: strips every non-digit from `number`, then
// drops a leading country code ("66") or a leading trunk "0" -- either
// way reducing it to its bare subscriber digits -- and checks whether
// that core digit string occurs anywhere in `tel`'s own digits (also
// stripped of everything but digits, so "+66 82-423-0617", "082-423-0617"
// and "66824230617" all contain the same core and compare equal,
// regardless of spaces, dashes, or the +66/leading-0 difference).
const phoneNumberPresent = (tel: string, number: string): boolean => {
	const telDigits = tel.replace(/\D/g, '')
	const numberDigits = number.replace(/\D/g, '')
	const numberCore = numberDigits.startsWith('66')
		? numberDigits.slice(2)
		: numberDigits.startsWith('0')
			? numberDigits.slice(1)
			: numberDigits

	return numberCore.length > 0 && telDigits.includes(numberCore)
}

// ============================================================
// PDF GENERATOR
// ============================================================

export const generateQuotationPDF = async (data: QuotationData) => {
	const jobName = getQuotationJobName(data)
	const pdf = new jsPDF('p', 'mm', 'a4')

	const pageWidth = pdf.internal.pageSize.getWidth()
	const pageHeight = pdf.internal.pageSize.getHeight()
	const margin = PDF_LAYOUT.page.margin
	const contentWidth = pageWidth - margin * 2

	const logoDataUrl = await loadImageAsDataUrl(cirrusLogoUrl)
	const LOGO_ASPECT = 824 / 226

	// [Companies -> core migration, claude_prompt.txt] "make the PDF code
	// load the same fields from GET /companies/:id (default bank account =
	// is_default) instead." The header's company-name list is NOT specific
	// to this quotation's own company (it always listed all 4 group legal
	// entities, unconditionally -- confirmed by reading the old COMPANY
	// constant) -- GET /companies (active only) replaces that. The bank
	// block IS this quotation's own company specifically -- GET
	// /companies/:id replaces the old BANKS[companyCode] lookup.
	const [activeCompanies, companyDetail] = await Promise.all([
		api.listCompanies(),
		api.getCompany(data.companyId),
	])
	const defaultBankAccount =
		companyDetail.bankAccounts.find((account) => account.isDefault) ?? companyDetail.bankAccounts[0]

	const FOOTER_HEIGHT = PDF_LAYOUT.footer.height
	const FOOTER_BOTTOM = PDF_LAYOUT.footer.bottomMargin
	const FOOTER_TOP = pageHeight - FOOTER_BOTTOM - FOOTER_HEIGHT
	const CONTENT_BOTTOM_MARGIN = PDF_LAYOUT.page.margin

	const contentLimit = () =>
		pageHeight - CONTENT_BOTTOM_MARGIN

	const OUTER_LINE = 0.1
	const INNER_LINE = 0.1

	const NAVY = [27, 79, 120] as const
	const BLUE = [31, 124, 196] as const
	const LIGHT_BLUE_FILL = [191, 220, 242] as const
	const BORDER = [0, 0, 0] as const
	const TEXT = [65, 65, 65] as const
	const NOTE_RED = [255, 0, 0] as const

	let y = 12

	const externalGroups = data.externalGroups ?? []
	const ctlItems = data.ctlItems ?? []

	const rows = buildQuotationRows(data.items, externalGroups, data.shippingRule)

	// claude_prompt.txt ("split the output into a Parts set and a CTL
	// set"), rule 5: lifted out of drawCostTable (which used to compute this
	// same expression locally) so the Parts-set/CTL-set gating decision
	// below can read it before any drawing happens.
	const hasItemRows = rows.pdfRows.some(
		(row) => row.kind === 'stock' || row.kind === 'external-part'
	)

	const ctlTotal = ctlItems.reduce((sum, item) => sum + item.total, 0)

	const {
		partsSubtotal: subtotal,
		shippingTotal,
		importTaxTotal,
		discountAmount,
		totalDue,
	} = computeQuotationTotals(
		data.items,
		externalGroups,
		ctlTotal,
		data.discountPercent || 0,
		data.shippingRule
	)

	// Same rounding as App.tsx's own totalExcVat/vat (and QuotationView's
	// mirror of it) -- round the exc-VAT figure first, then derive VAT as
	// the remainder, so all three places can never disagree by a cent at
	// a rounding-boundary total.
	const totalExcVat = Math.round((totalDue / 1.07) * 100) / 100
	const vat = Math.round((totalDue - totalExcVat) * 100) / 100

	const setFont = (size: number, bold = false, italic = false) => {
		let style = 'normal'

		if (bold && italic) {
			style = 'bolditalic'
		} else if (bold) {
			style = 'bold'
		} else if (italic) {
			style = 'italic'
		}

		pdf.setFont('helvetica', style)
		pdf.setFontSize(size)
		pdf.setTextColor(...TEXT)
	}

	const getCenterY = (rowY: number, rowHeight: number) =>
		rowY + rowHeight / 2

	const drawCenteredText = (
		text: string,
		x: number,
		rowY: number,
		rowHeight: number,
		options: any = {}
	) => {
		pdf.text(text, x, getCenterY(rowY, rowHeight), {
			...options,
			baseline: 'middle',
		})
	}

	const drawCenteredTextBlock = (
		lines: string[],
		x: number,
		rowY: number,
		rowHeight: number,
		lineHeight: number,
		options: any = {}
	) => {
		const blockHeight = lines.length * lineHeight
		const startY = rowY + (rowHeight - blockHeight) / 2 + lineHeight / 2

		pdf.text(lines, x, startY, {
			...options,
			baseline: 'middle',
		})
	}

	// claude_prompt.txt ("Quotation PDF — wrap the Job Description text"):
	// splits on explicit line breaks ("\n" or "\r\n", normalized to "\n"
	// first) and wraps each resulting line separately at maxWidth (so a
	// wrapped line never bridges two lines the user actually typed). Any
	// run of one or more consecutive blank lines collapses to exactly one
	// blank line; a blank line at the very start or end is dropped
	// entirely. Tabs and multiple spaces inside a line are left untouched --
	// nothing here trims or collapses whitespace within a line, only whole
	// blank lines.
	const wrapJobDescriptionLines = (text: string, maxWidth: number): string[] => {
		const rawLines = text.replace(/\r\n/g, '\n').split('\n')

		let start = 0
		while (start < rawLines.length && rawLines[start] === '') start++

		let end = rawLines.length
		while (end > start && rawLines[end - 1] === '') end--

		const trimmed = rawLines.slice(start, end)

		const collapsed: string[] = []
		for (const line of trimmed) {
			if (line === '' && collapsed[collapsed.length - 1] === '') continue
			collapsed.push(line)
		}

		const wrapped = collapsed.flatMap((line) =>
			line === '' ? [''] : (pdf.splitTextToSize(line, maxWidth) as string[])
		)

		return wrapped.length > 0 ? wrapped : ['']
	}

	const drawPageHeader = () => {
		y = PDF_LAYOUT.header.top

		const logoX = margin
		const logoY = y
		const logoHeight = PDF_LAYOUT.header.logoHeight
		const logoWidth = logoHeight * LOGO_ASPECT

		pdf.addImage(logoDataUrl, 'PNG', logoX, logoY, logoWidth, logoHeight)

		pdf.setTextColor(...TEXT)
		pdf.setFont('helvetica', 'normal')
		pdf.setFontSize(7)

		activeCompanies.forEach((company, index) => {
			pdf.text(company.name, logoX + logoWidth + 3, y + 2 + index * 4)
		})

		setFont(9)

		pdf.text('Quotation #', pageWidth - 43, y + 19, {
			align: 'right',
		})

		setFont(9, true)

		pdf.text(data.quotationNo || 'DRAFT', pageWidth - margin, y + 19, {
			align: 'right',
		})

		setFont(9)

		pdf.text('Date:', pageWidth - 43, y + 23, {
			align: 'right',
		})

		pdf.text(formatDate(data.quotationDate), pageWidth - margin, y + 23, {
			align: 'right',
		})

		setFont(20)

		pdf.text(`${jobName || '-'} / Quotation`, margin + 1, y + 23)

		const barY = y + 25
		const barHeight = PDF_LAYOUT.header.jobBarHeight

		pdf.setFillColor(...NAVY)
		pdf.rect(margin, barY, contentWidth, barHeight, 'F')

		pdf.setTextColor(255, 255, 255)
		pdf.setFont('helvetica', 'bold')
		pdf.setFontSize(11)

		drawCenteredText('Job Description', pageWidth / 2, barY, barHeight, {
			align: 'center',
		})

		const jobBoxY = barY + PDF_LAYOUT.header.jobBarHeight

		const jobText = data.jobDescription || jobName || '-'

		// claude_prompt.txt ("Quotation PDF — wrap the Job Description
		// text"): same font/size kept (setFont(11, true), unchanged), set
		// here (before measuring) so splitTextToSize wraps at this font's
		// real character widths.
		setFont(11, true)

		// No existing left/right padding constant for this box -- using
		// the same 2 mm-per-side padding the Cost Items table's own
		// item-name cells use (xDescription + 2 / descriptionWidth - 4).
		const JOB_DESC_PADDING_H = 2
		const jobLines = wrapJobDescriptionLines(
			jobText,
			contentWidth - JOB_DESC_PADDING_H * 2
		)

		// No existing line-height constant for this text either -- derived
		// with the same `fontSize * 0.4` convention this file already uses
		// for the only other dynamically-wrapped text block (the Cost
		// Items table's own item-name cells, see drawPartRows below).
		const JOB_DESC_LINE_HEIGHT = 11 * 0.4
		// Backed out so exactly 1 line reproduces today's fixed
		// jobBoxHeight exactly (1 x lineHeight + padding = jobBoxHeight).
		const JOB_DESC_VERTICAL_PADDING =
			PDF_LAYOUT.header.jobBoxHeight - JOB_DESC_LINE_HEIGHT

		const jobBoxHeight = Math.max(
			PDF_LAYOUT.header.jobBoxHeight,
			jobLines.length * JOB_DESC_LINE_HEIGHT + JOB_DESC_VERTICAL_PADDING
		)

		pdf.setDrawColor(...BORDER)
		pdf.setLineWidth(OUTER_LINE)

		pdf.rect(margin, jobBoxY, contentWidth, jobBoxHeight)

		setFont(11, true)

		drawCenteredTextBlock(
			jobLines,
			pageWidth / 2,
			jobBoxY,
			jobBoxHeight,
			JOB_DESC_LINE_HEIGHT,
			{ align: 'center' }
		)

		y = jobBoxY + jobBoxHeight
	}

	// ========================================================
	// COST ITEM TABLE
	// ========================================================

	const qtyWidth = PDF_LAYOUT.columns.qty
	const unitWidth = PDF_LAYOUT.columns.unit
	const priceWidth = PDF_LAYOUT.columns.price
	const totalWidth = PDF_LAYOUT.columns.total

	const descriptionWidth =
		contentWidth - qtyWidth - unitWidth - priceWidth - totalWidth

	const xDescription = margin
	const xQty = xDescription + descriptionWidth
	const xUnit = xQty + qtyWidth
	const xPrice = xUnit + unitWidth
	const xTotal = xPrice + priceWidth

	const drawTableHeaderRow = () => {
		const headerHeight = PDF_LAYOUT.table.headerHeight
		const rowY = y

		pdf.setFillColor(...BLUE)
		pdf.setDrawColor(...BORDER)
		pdf.setLineWidth(OUTER_LINE)

		pdf.rect(margin, rowY, contentWidth, headerHeight, 'F')
		pdf.rect(margin, rowY, contentWidth, headerHeight)

		pdf.setLineWidth(INNER_LINE)

		pdf.line(xQty, rowY, xQty, rowY + headerHeight)
		pdf.line(xUnit, rowY, xUnit, rowY + headerHeight)
		pdf.line(xPrice, rowY, xPrice, rowY + headerHeight)
		pdf.line(xTotal, rowY, xTotal, rowY + headerHeight)

		pdf.setTextColor(255, 255, 255)
		pdf.setFont('helvetica', 'bold')
		pdf.setFontSize(PDF_LAYOUT.typography.tableHeader)

		drawCenteredText('Cost Items', xDescription + 2, rowY, headerHeight)

		drawCenteredText('Qty', xQty + qtyWidth / 2, rowY, headerHeight, {
			align: 'center',
		})

		drawCenteredText('Unit', xUnit + unitWidth / 2, rowY, headerHeight, {
			align: 'center',
		})

		drawCenteredText(
			'Price THB / unit',
			xPrice + priceWidth / 2,
			rowY,
			headerHeight,
			{ align: 'center' }
		)

		drawCenteredText('Total', xTotal + totalWidth / 2, rowY, headerHeight, {
			align: 'center',
		})

		y += headerHeight
	}

	const drawSectionLabelRow = (label: string) => {
		const rowHeight = PDF_LAYOUT.table.sectionHeight
		const rowY = y

		pdf.setDrawColor(...BORDER)
		pdf.setLineWidth(INNER_LINE)

		pdf.rect(margin, rowY, contentWidth, rowHeight)

		setFont(PDF_LAYOUT.typography.section, true)

		drawCenteredText(label, xDescription + 2, rowY, rowHeight, {
			align: 'left',
		})

		y += rowHeight
	}

	const ensureSpace = (needed: number) => {
		if (y + needed > contentLimit()) {
			pdf.addPage()
			drawPageHeader()
			drawTableHeaderRow()
		}
	}

	// claude_prompt.txt ("insert one blank spacer row before each new
	// 'Part needed - ...' section"): a drawn-only row, not a data row --
	// never added to rows.pdfRows/noBrandRows/brandedRows, so it cannot
	// affect the Items Total amount, the Summary, or the merged-row logic.
	// Same height as a one-line item row (Math.max(itemMinHeight, 1 x
	// lineHeight + itemPadding) = Math.max(5, 1x3+2) = 5, which is exactly
	// PDF_LAYOUT.table.itemMinHeight already -- no new height value).
	// Draws only the outer rect (top, bottom, left, right of this row),
	// the same single call every other row already uses for its own outer
	// frame -- so the table's left/right edges and the horizontal line
	// between this row and its neighbours are continuous, exactly as any
	// other row boundary. Omits: the 4 inner column-divider pdf.line(...)
	// calls every other row draws, and all text.
	const drawSpacerRow = () => {
		const rowHeight = PDF_LAYOUT.table.itemMinHeight
		const rowY = y

		pdf.setDrawColor(...BORDER)
		pdf.setLineWidth(INNER_LINE)

		pdf.rect(margin, rowY, contentWidth, rowHeight)

		y += rowHeight
	}

	// claude_prompt.txt, step 5: reuses the existing ensureSpace() page-break
	// logic for the (spacer + section row) pair, together. The existing
	// code has no pre-existing logic keeping a section row together with
	// its first item row (confirmed by reading drawSectionLabelRow, which
	// calls no ensureSpace of its own at all) -- so this does not extend
	// that to the first item row either, only to the spacer+section pair
	// this task asks for. If ensureSpace() breaks to a new page (detected
	// by y changing -- ensureSpace leaves y untouched when nothing needs
	// to move), the repeated table header is followed straight by the
	// section row, with no spacer at the top of the new page and none left
	// behind alone at the bottom of the old one.
	const drawSectionWithSpacer = (label: string, isFirstSection: boolean) => {
		if (isFirstSection) {
			drawSectionLabelRow(label)
			return
		}

		const spacerHeight = PDF_LAYOUT.table.itemMinHeight
		const yBeforeEnsure = y

		ensureSpace(spacerHeight + PDF_LAYOUT.table.sectionHeight)

		if (y === yBeforeEnsure) {
			drawSpacerRow()
		}

		drawSectionLabelRow(label)
	}

	const ensureBlockSpace = (needed: number) => {
		if (y + needed > contentLimit()) {
			pdf.addPage()
			drawPageHeader()
		}
	}

	type PartPdfRow = Extract<PdfRow, { kind: 'stock' | 'external-part' }>

	const drawCostTable = () => {
		drawTableHeaderRow()

		const stockRows = rows.pdfRows.filter((row) => row.kind === 'stock')

		const externalPartRows = rows.pdfRows.filter(
			(row) => row.kind === 'external-part'
		)

		const shippingRows = rows.pdfRows.filter(
			(row) => row.kind === 'external-shipping'
		)

		const importTaxRows = rows.pdfRows.filter(
			(row) => row.kind === 'import-tax'
		)

		const noBrandRows: PartPdfRow[] = [
			...stockRows,
			...externalPartRows.filter((row) => !row.brand.trim()),
		]

		const brandedRows = new Map<string, typeof externalPartRows>()

		externalPartRows.forEach((row) => {
			const brand = row.brand.trim()

			if (!brand) return

			const brandKey = brand.toLowerCase()

			if (!brandedRows.has(brandKey)) {
				brandedRows.set(brandKey, [])
			}

			brandedRows.get(brandKey)!.push(row)
		})

		const drawPartRows = (partRows: PartPdfRow[]) => {
			partRows.forEach((row) => {
				const name = row.kind === 'stock' ? row.item.partName : row.part.partName
				const qty = row.kind === 'stock' ? row.item.qty : row.part.quotationQty
				const unit = row.kind === 'stock' ? row.item.unit : row.part.unit
				const unitPrice = row.kind === 'stock' ? row.item.unitPrice : row.part.unitPrice

				const fontSize = PDF_LAYOUT.typography.tableText
				setFont(fontSize)

				const lines = pdf.splitTextToSize(
					name || '-',
					descriptionWidth - 4
				)

				// line height จากขนาดฟอนต์ (ไม่ hardcode)
				const lineHeight = fontSize * 0.4
				const rowHeight = Math.max(
					PDF_LAYOUT.table.itemMinHeight,
					lines.length * lineHeight + PDF_LAYOUT.table.itemPadding
				)

				ensureSpace(rowHeight)

				const rowY = y

				pdf.setDrawColor(...BORDER)
				pdf.setLineWidth(INNER_LINE)

				pdf.rect(margin, rowY, contentWidth, rowHeight)

				pdf.line(xQty, rowY, xQty, rowY + rowHeight)
				pdf.line(xUnit, rowY, xUnit, rowY + rowHeight)
				pdf.line(xPrice, rowY, xPrice, rowY + rowHeight)
				pdf.line(xTotal, rowY, xTotal, rowY + rowHeight)

				setFont(fontSize)

				drawCenteredTextBlock(
					lines,
					xDescription + 2,
					rowY,
					rowHeight,
					lineHeight
				)

				drawCenteredText(
					formatQty(qty),
					xQty + qtyWidth / 2,
					rowY,
					rowHeight,
					{ align: 'center' }
				)

				drawCenteredText(
					unit?.toUpperCase() || 'EA',
					xUnit + unitWidth / 2,
					rowY,
					rowHeight,
					{ align: 'center' }
				)

				drawCenteredText(
					unitPrice === 0 ? '' : formatMoney(unitPrice),
					xPrice + priceWidth - 2,
					rowY,
					rowHeight,
					{ align: 'right' }
				)

				drawCenteredText(
					qty * unitPrice === 0 ? '' : formatMoney(qty * unitPrice),
					xTotal + totalWidth - 2,
					rowY,
					rowHeight,
					{ align: 'right' }
				)

				y += rowHeight
			})
		}

		const drawShippingRow = (label: string, amount: number) => {
			const rowHeight = PDF_LAYOUT.table.shippingHeight

			ensureSpace(rowHeight)

			const rowY = y

			pdf.setDrawColor(...BORDER)
			pdf.setLineWidth(INNER_LINE)

			pdf.rect(margin, rowY, contentWidth, rowHeight)

			pdf.line(xQty, rowY, xQty, rowY + rowHeight)
			pdf.line(xUnit, rowY, xUnit, rowY + rowHeight)
			pdf.line(xPrice, rowY, xPrice, rowY + rowHeight)
			pdf.line(xTotal, rowY, xTotal, rowY + rowHeight)

			setFont(PDF_LAYOUT.typography.small, false, true) // italic

			// label ชิดขวาของคอลัมน์ description
			drawCenteredText(label, xQty - 2, rowY, rowHeight, {
				align: 'right',
			})

			// Qty = 1
			drawCenteredText('1', xQty + qtyWidth / 2, rowY, rowHeight, {
				align: 'center',
			})

			// Unit = LOT
			drawCenteredText('LOT', xUnit + unitWidth / 2, rowY, rowHeight, {
				align: 'center',
			})

			// Price
			drawCenteredText(
				formatMoney(amount),
				xPrice + priceWidth - 2,
				rowY,
				rowHeight,
				{ align: 'right' }
			)

			// Total
			drawCenteredText(
				formatMoney(amount),
				xTotal + totalWidth - 2,
				rowY,
				rowHeight,
				{ align: 'right' }
			)

			y += rowHeight
		}

		const drawImportTaxRow = (amount: number) => {
			const rowHeight = PDF_LAYOUT.table.importTaxHeight

			ensureSpace(rowHeight)

			const rowY = y

			pdf.setDrawColor(...BORDER)
			pdf.setLineWidth(INNER_LINE)

			pdf.rect(margin, rowY, contentWidth, rowHeight)

			pdf.line(xQty, rowY, xQty, rowY + rowHeight)
			pdf.line(xUnit, rowY, xUnit, rowY + rowHeight)
			pdf.line(xPrice, rowY, xPrice, rowY + rowHeight)
			pdf.line(xTotal, rowY, xTotal, rowY + rowHeight)

			setFont(PDF_LAYOUT.typography.small, false, true) // italic

			// label ชิดขวาของคอลัมน์ description
			drawCenteredText(
				'Estimated Import Tax',
				xQty - 2,
				rowY,
				rowHeight,
				{ align: 'right' }
			)

			// Qty / Unit / Price = "-"
			drawCenteredText('-', xQty + qtyWidth / 2, rowY, rowHeight, {
				align: 'center',
			})
			drawCenteredText('-', xUnit + unitWidth / 2, rowY, rowHeight, {
				align: 'center',
			})
			drawCenteredText('-', xPrice + priceWidth / 2, rowY, rowHeight, {
				align: 'center',
			})

			// Total
			drawCenteredText(
				amount === 0 ? '-' : formatMoney(amount),
				xTotal + totalWidth - 2,
				rowY,
				rowHeight,
				{ align: 'right' }
			)

			y += rowHeight
		}

		// claude_prompt.txt: "except the first section row of the table" --
		// tracked across both the no-brand branch and the branded loop
		// below, since whichever of the two draws first is the table's
		// actual first section (e.g. when there are no no-brand rows at
		// all, the first branded section is the first section drawn).
		let isFirstSection = true

		if (noBrandRows.length > 0) {
			drawSectionWithSpacer('Part needed', isFirstSection)
			isFirstSection = false
			drawPartRows(noBrandRows)
		}

		brandedRows.forEach((partRows, brandKey) => {
			const brand = partRows[0]?.brand.trim() || brandKey

			drawSectionWithSpacer(`Part needed - ${brand}`, isFirstSection)
			isFirstSection = false
			drawPartRows(partRows)

			const brandShippingRows = shippingRows.filter(
				(row) => row.brand.trim().toLowerCase() === brandKey
			)

			brandShippingRows.forEach((row) => {
				drawShippingRow(row.label, row.amount)
			})

			const brandImportTaxRows = importTaxRows.filter(
				(row) => row.brand.trim().toLowerCase() === brandKey
			)

			brandImportTaxRows.forEach((row) => {
				drawImportTaxRow(row.amount)
			})
		})

		const noBrandShippingRows = shippingRows.filter(
			(row) => !row.brand.trim()
		)

		noBrandShippingRows.forEach((row) => {
			drawShippingRow(row.label, row.amount)
		})

		const noBrandImportTaxRows = importTaxRows.filter(
			(row) => !row.brand.trim()
		)

		noBrandImportTaxRows.forEach((row) => {
			drawImportTaxRow(row.amount)
		})

		if (hasItemRows) {
			const rowHeight = PDF_LAYOUT.ctl.totalHeight
			const discountHeight = (data.discountPercent || 0) > 0
				? PDF_LAYOUT.table.discountHeight
				: 0

			ensureSpace(rowHeight + discountHeight)

			const rowY = y

			pdf.setDrawColor(...BORDER)
			pdf.setLineWidth(INNER_LINE)
			pdf.rect(margin, rowY, contentWidth, rowHeight)
			pdf.line(xPrice, rowY, xPrice, rowY + rowHeight)
			pdf.line(xTotal, rowY, xTotal, rowY + rowHeight)

			setFont(6.8)
			drawCenteredText('Items Total:', xPrice - 2, rowY, rowHeight, {
				align: 'right',
			})

			setFont(6.8, true)
			drawCenteredText(
				formatMoney(subtotal + shippingTotal + importTaxTotal),
				xTotal + totalWidth - 2,
				rowY,
				rowHeight,
				{ align: 'right' }
			)

			y += rowHeight
		}

		if ((data.discountPercent || 0) > 0) {
			const rowHeight = PDF_LAYOUT.table.discountHeight

			ensureSpace(rowHeight)

			const rowY = y

			pdf.setDrawColor(...BORDER)
			pdf.setLineWidth(INNER_LINE)

			// กรอบนอก
			pdf.rect(margin, rowY, contentWidth, rowHeight)

			// เส้นแบ่งแค่ 2 เส้น → 3 คอลัมน์: Discount | % | total
			pdf.line(xPrice, rowY, xPrice, rowY + rowHeight)
			pdf.line(xTotal, rowY, xTotal, rowY + rowHeight)

			setFont(PDF_LAYOUT.typography.tableText, true) // bold

			// คอลัมน์ 1: "Discount" ชิดขวา
			drawCenteredText(
				'Discount',
				xPrice - 2,
				rowY,
				rowHeight,
				{ align: 'right' }
			)

			// คอลัมน์ 2: "%" ชิดขวา
			drawCenteredText(
				`${data.discountPercent}%`,
				xPrice + priceWidth - 2,
				rowY,
				rowHeight,
				{ align: 'right' }
			)

			// คอลัมน์ 3: ยอดเงิน ชิดขวา
			drawCenteredText(
				`-${formatMoney(discountAmount)}`,
				xTotal + totalWidth - 2,
				rowY,
				rowHeight,
				{ align: 'right' }
			)

			y += rowHeight
		}
	}

	// ========================================================
	// SHIPPING INFO
	// ========================================================

	const drawShippingInfo = () => {
		if (!PDF_LAYOUT.shipping.show) return

		const externalGroups = data.externalGroups ?? []
		if (externalGroups.length === 0) return

		const delivery = calculateEstimatedDelivery(externalGroups)
		if (!delivery) return

		const shippingText = `${PDF_LAYOUT.shipping.label} ${PDF_LAYOUT.shipping.deliveryLabel} ${delivery.text}.`

		setFont(PDF_LAYOUT.typography.note, false, true)

		const maxWidth =
			contentWidth - PDF_LAYOUT.shipping.paddingHorizontal * 2

		// jspdf types this as `any`; it is a string[] in practice (and used as
		// one below), so pin it down to avoid implicit-any in the loop.
		const lines: string[] = pdf.splitTextToSize(shippingText, maxWidth)
		const lineHeight = PDF_LAYOUT.shipping.lineHeight
		const boxHeight =
			lines.length * lineHeight +
			PDF_LAYOUT.shipping.paddingVertical * 2

		ensureBlockSpace(boxHeight)

		const boxY = y

		pdf.setFillColor(
			PDF_LAYOUT.shipping.backgroundColor,
			PDF_LAYOUT.shipping.backgroundColor,
			PDF_LAYOUT.shipping.backgroundColor
		)

		pdf.setDrawColor(...BORDER)
		pdf.setLineWidth(OUTER_LINE)

		pdf.rect(margin, boxY, contentWidth, boxHeight, 'FD')

		setFont(PDF_LAYOUT.typography.note, false, true)
		pdf.setTextColor(...PDF_LAYOUT.shipping.textColor)

		let textY =
			boxY +
			PDF_LAYOUT.shipping.paddingVertical +
			lineHeight / 2

		lines.forEach((line) => {
			pdf.text(line, margin + contentWidth / 2, textY, {
				align: 'center',
				baseline: 'middle',
			})

			textY += lineHeight
		})

		y += boxHeight + PDF_LAYOUT.shipping.gapAfter
	}

	// ========================================================
	// NOTES
	// ========================================================

	const drawNotes = () => {
		const noteText = (data.note ?? '').trim()
		if (!noteText) return

		const maxWidth = contentWidth - 8

		pdf.setFont('helvetica', 'bolditalic')
		pdf.setFontSize(PDF_LAYOUT.typography.note)

		const lines: string[] = pdf.splitTextToSize(noteText, maxWidth)
		const lineHeight = PDF_LAYOUT.notes.lineHeight
		const boxHeight = lines.length * lineHeight + PDF_LAYOUT.notes.paddingVertical

		ensureBlockSpace(boxHeight)

		const boxY = y

		// Background and border
		pdf.setFillColor(255, 255, 255)
		pdf.setDrawColor(...BORDER)
		pdf.setLineWidth(OUTER_LINE)
		pdf.rect(margin, boxY, contentWidth, boxHeight, 'FD')

		// Text style
		pdf.setTextColor(...NOTE_RED)
		pdf.setFont('helvetica', 'bolditalic')
		pdf.setFontSize(PDF_LAYOUT.typography.note)

		// Center horizontally and vertically
		const centerX = margin + contentWidth / 2
		const totalTextHeight = lines.length * lineHeight
		let noteY = boxY + (boxHeight - totalTextHeight) / 2 + lineHeight / 2

		lines.forEach((line) => {
			pdf.text(line, centerX, noteY, {
				align: 'center',
				baseline: 'middle',
			})
			noteY += lineHeight
		})

		y += boxHeight
	}

	// ========================================================
	// CTL TABLE
	// ========================================================

	const ctlPriceWidth = 31
	const ctlTotalWidth = 31

	const ctlDescWidth = contentWidth - ctlPriceWidth - ctlTotalWidth

	const xCtlDesc = margin
	const xCtlPrice = xCtlDesc + ctlDescWidth
	const xCtlTotal = xCtlPrice + ctlPriceWidth

	const drawCtlTable = () => {
		if (ctlItems.length === 0) return

		let estimated =
			PDF_LAYOUT.ctl.headerHeight +
			PDF_LAYOUT.ctl.totalHeight

		ctlItems.forEach((item) => {
			estimated += PDF_LAYOUT.ctl.itemHeight

			if (item.note) {
				setFont(6.2, false, true)

				const noteLines = pdf.splitTextToSize(
					item.note,
					ctlDescWidth - 4
				)

				estimated += Math.max(
					PDF_LAYOUT.ctl.noteMinHeight,
					noteLines.length * PDF_LAYOUT.ctl.noteLineHeight +
					PDF_LAYOUT.ctl.notePadding
				)
			}
		})

		ensureBlockSpace(estimated)

		const barHeight = PDF_LAYOUT.ctl.headerHeight
		const barY = y

		pdf.setFillColor(...BLUE)
		pdf.rect(margin, barY, contentWidth, barHeight, 'F')

		pdf.setTextColor(255, 255, 255)
		pdf.setFont('helvetica', 'bold')
		pdf.setFontSize(7)

		drawCenteredText(
			'Consumables / Transportation / Labour Cost (CTL Cost)',
			xCtlDesc + 2,
			barY,
			barHeight
		)

		drawCenteredText(
			'Price THB/ unit',
			xCtlPrice + ctlPriceWidth / 2,
			barY,
			barHeight,
			{ align: 'center' }
		)

		drawCenteredText(
			'Total',
			xCtlTotal + ctlTotalWidth / 2,
			barY,
			barHeight,
			{ align: 'center' }
		)

		y += barHeight

		const drawRow = (
			rowHeight: number,
			withDivider: boolean,
			draw: (centerY: number, rowY: number) => void
		) => {
			const rowY = y
			const centerY = getCenterY(rowY, rowHeight)

			pdf.setDrawColor(...BORDER)
			pdf.setLineWidth(INNER_LINE)

			pdf.rect(margin, rowY, contentWidth, rowHeight)

			if (withDivider) {
				pdf.line(
					xCtlPrice,
					rowY,
					xCtlPrice,
					rowY + rowHeight
				)

				pdf.line(
					xCtlTotal,
					rowY,
					xCtlTotal,
					rowY + rowHeight
				)
			}

			draw(centerY, rowY)

			y += rowHeight
		}

		ctlItems.forEach((item) => {
			const rowHeight = PDF_LAYOUT.ctl.itemHeight

			drawRow(rowHeight, true, (centerY) => {
				setFont(6.8, true)

				pdf.text(item.label, xCtlDesc + 2, centerY, {
					baseline: 'middle',
				})

				pdf.text(
					formatMoney(item.price),
					xCtlPrice + ctlPriceWidth - 2,
					centerY,
					{ align: 'right', baseline: 'middle' }
				)

				pdf.text(
					formatMoney(item.total),
					xCtlTotal + ctlTotalWidth - 2,
					centerY,
					{ align: 'right', baseline: 'middle' }
				)
			})

			if (item.note) {
				setFont(6.2, false, true)

				const noteLines = pdf.splitTextToSize(
					item.note,
					ctlDescWidth - 4
				)

				const noteRowHeight = Math.max(
					PDF_LAYOUT.ctl.noteMinHeight,
					noteLines.length * PDF_LAYOUT.ctl.noteLineHeight +
					PDF_LAYOUT.ctl.notePadding
				)

				drawRow(noteRowHeight, true, (_centerY, rowY) => {
					setFont(6.2, false, true)

					drawCenteredTextBlock(
						noteLines,
						xCtlDesc + 2,
						rowY,
						noteRowHeight,
						PDF_LAYOUT.ctl.noteLineHeight,
						{
							lineHeightFactor:
								(PDF_LAYOUT.ctl.noteLineHeight * pdf.internal.scaleFactor) /
								pdf.getFontSize(),
						}
					)
				})
			}
		})

		drawRow(PDF_LAYOUT.ctl.totalHeight, true, (centerY) => {
			setFont(6.8)

			pdf.text('CTL Total:', xCtlPrice - 2, centerY, {
				align: 'right',
				baseline: 'middle',
			})

			setFont(6.8, true)

			pdf.text(
				formatMoney(ctlTotal),
				xCtlTotal + ctlTotalWidth - 2,
				centerY,
				{ align: 'right', baseline: 'middle' }
			)
		})

	}

	// ========================================================
	// SUMMARY
	// ========================================================

	// claude_prompt.txt ("show the Summary amounts only on the last set"),
	// Change 1: every amount cell shows "-" (the same dash the Total
	// Discount row already prints when there is no discount) in every set
	// except the last one actually produced; the rows, labels, box, fills,
	// fonts and sizes are unchanged in every set.
	const drawSummary = (isLastSet: boolean) => {
		const summaryWidth = ctlPriceWidth + ctlTotalWidth
		const rowHeight = PDF_LAYOUT.summary.rowHeight
		const x = pageWidth - margin - summaryWidth

		const summaryRows: [string, string, boolean][] = [
			['Total', isLastSet ? formatMoney(subtotal + shippingTotal + importTaxTotal) : '-', false],
			...(ctlItems.length > 0
				? [['Total CTL', isLastSet ? formatMoney(ctlTotal) : '-', false] as [string, string, boolean]]
				: []),
			[
				'Total Discount',
				!isLastSet || discountAmount === 0 ? '-' : `- ${formatMoney(discountAmount)}`,
				false,
			],
			['Total Exc. VAT', isLastSet ? formatMoney(totalExcVat) : '-', true],
			['VAT 7%', isLastSet ? formatMoney(vat) : '-', true],
			['Total Due', isLastSet ? formatMoney(totalDue) : '-', true],
		]

		const blockHeight =
			summaryRows.length * rowHeight + PDF_LAYOUT.summary.bottomSpacing

		ensureBlockSpace(blockHeight)

		const startY = y

		pdf.setFillColor(...LIGHT_BLUE_FILL)
		pdf.setDrawColor(...BORDER)
		pdf.setLineWidth(OUTER_LINE)

		pdf.rect(x, startY, summaryWidth, summaryRows.length * rowHeight, 'FD')

		// เส้นแบ่งแนวตั้งกลาง
		pdf.setLineWidth(INNER_LINE)
		pdf.line(
			x + ctlPriceWidth,
			startY,
			x + ctlPriceWidth,
			startY + summaryRows.length * rowHeight
		)

		summaryRows.forEach(([label, value, bold], index) => {
			const rowY = startY + index * rowHeight

			if (index > 0) {
				pdf.setLineWidth(INNER_LINE)
				pdf.line(x, rowY, x + summaryWidth, rowY)
			}

			setFont(PDF_LAYOUT.typography.summary, bold)

			drawCenteredText(label, x + 3, rowY, rowHeight)

			drawCenteredText(
				value,
				x + summaryWidth - 3,
				rowY,
				rowHeight,
				{ align: 'right' }
			)
		})

		y = startY + summaryRows.length * rowHeight + PDF_LAYOUT.summary.bottomSpacing
	}

	// ========================================================
	// PAGE FOOTER
	// ========================================================

	// claude_prompt.txt ("replace the spacing squeeze with a font-size
	// reduction"): the previous round fit the footer into 75 mm (step 7 of
	// the prior round) by tightening spacing, which caused text overlap.
	// This round restores every one of those spacings to its pre-squeeze
	// (85 mm era) value -- see the "was X" comments below -- and instead
	// shrinks every footer font by one common ratio, 0.8 (4/5), each
	// rounded to the nearest 0.25 pt:
	//   heading  (Payment Terms:/Remarks: red headings, Bank Information:
	//             title)       10   -> 8.0
	//   body     (payment line, Remarks lines, Bank Information lines)
	//                           8    -> 6.5
	//   sigLabel (Prepared by/Approved by/Customer Acceptance)
	//                           6.8  -> 5.5
	//   sigValue (signature placeholder + date lines)
	//                           6.2  -> 5.0
	// 0.8 is the largest ratio for which the footer fits inside 75 mm: the
	// next size up for the body font (6.75, from ratio 0.85) overflows the
	// 75 mm footer by ~0.11 mm (content bottom 289.11 mm); 6.5 pt fits with
	// ~1.47 mm of margin. All four sizes stay at or above the 6.0 pt floor,
	// so the "stop and report" guard never triggers.
	const FOOTER_FONT = {
		heading: 8.0,
		body: 6.5,
		sigLabel: 5.5,
		sigValue: 5.0,
	}
	const FOOTER_FONT_RATIO = 0.8
	// The body font's own effective ratio after rounding to 0.25 pt
	// (6.5 / 8 = 0.8125, not exactly FOOTER_FONT_RATIO) -- used for every
	// piece of geometry whose text is actually drawn at FOOTER_FONT.body
	// (the Remarks line height and the Bank Information box's own line
	// spacing), so that geometry matches the font that is actually
	// rendered, not the pre-rounding nominal ratio.
	const FOOTER_BODY_RATIO = FOOTER_FONT.body / 8

	// claude_prompt.txt ("move the Bank Information box beside Payment
	// Terms / Remarks, and put the three signature blocks in one row at
	// the bottom"), step 3: Prepared by / Approved by / Customer
	// Acceptance now form ONE row of three equal-width blocks spanning the
	// full content width (each starting at the left edge of its own
	// third), instead of two blocks stacked in a narrow right-hand column.
	// Each block keeps its existing 3-line structure, strings, fonts,
	// sizes, colors, and the existing vertical spacing between its own
	// lines (linePitch 8 -> 6.4, datePitch 13 -> 10.4, already scaled by
	// the common font ratio from the previous round) -- only the shared
	// row top (rowTop, passed in) and each block's own x changed.
	const drawSignature = (rowTop: number) => {
		// Four equal blocks now: Checked by sits between Prepared by and Approved by
		const blockWidth = contentWidth / 4
		const linePitch = 8 * FOOTER_FONT_RATIO
		const datePitch = 13 * FOOTER_FONT_RATIO

		const blocks: [string, string][] = [
			['Prepared by', data.issuerName || '(..............................................)'],
			['Checked by', '(..............................................)'],
			['Approved by', '(..............................................)'],
			['Customer Acceptance', '(..............................................)'],
		]

		blocks.forEach(([title, line], index) => {
			const x = margin + index * blockWidth

			setFont(FOOTER_FONT.sigLabel, true)
			pdf.text(title, x, rowTop)

			setFont(FOOTER_FONT.sigValue)
			pdf.text(line, x, rowTop + linePitch)
			pdf.text(`Date: .........................................`, x, rowTop + datePitch)
		})
	}

	const drawPageFooter = () => {
		const footerTop = FOOTER_TOP

		// ========================================================
		// LEFT COLUMN: Payment Terms / Remarks
		// ========================================================
		// claude_prompt.txt, step 1: unchanged from the previous round --
		// same x, same fonts/colors, same restored (85 mm-era) spacing,
		// same wrapping width. Only the Bank Information box that used to
		// follow them here is gone (it is now the right column below).
		let fy = footerTop

		pdf.setTextColor(...NOTE_RED)
		pdf.setFont('helvetica', 'bold')
		pdf.setFontSize(FOOTER_FONT.heading)

		pdf.text('Payment Terms:', margin, fy)
		fy += 5

		setFont(FOOTER_FONT.body)

		pdf.text(
			`- Full payment is needed to confirm the order. (${formatMoney(totalDue)} THB)`,
			margin + 2,
			fy
		)

		fy += 4

		pdf.setTextColor(...NOTE_RED)
		pdf.setFont('helvetica', 'bold')
		pdf.setFontSize(FOOTER_FONT.heading)

		pdf.text('Remarks:', margin, fy)
		fy += 5

		setFont(FOOTER_FONT.body)

		const remarks = [
			'This quotation is only the estimate price and valid for 30 days. VAT is included.',
			'Please be reminded that additional charges might occur if:',
			'  (a) unforeseeable problems are found during the work progress',
			'  (b) there is work beyond the scope as mentioned in this quotation',
			'  (c) there are conditions at the job site which slow down or stop the work progress',
			'Labour cost is not included. Shipping cost is not all included. Please refer to each item.',
			'Delivery time is to be confirmed at the time of order, depending on product availability.',
			'Project start date can be confirmed after deposit or full payment is made.',
		]

		// The remark line's own text height scales with the body font's
		// effective ratio (3.5 at the old 8 pt -> 3.5 * 0.8125 = 2.84375 at
		// the new 6.5 pt); the "+ 1" gap after each line is restored flat,
		// not scaled.
		const remarkLineHeight = 3.5 * FOOTER_BODY_RATIO

		remarks.forEach((remark) => {
			const lines = pdf.splitTextToSize(
				`- ${remark}`,
				contentWidth
			)

			pdf.text(lines, margin + 2, fy)
			fy += lines.length * remarkLineHeight + 1
		})

		// claude_prompt.txt ("tighten the footer..."), Change 1, step 1:
		// the left column's own bottom, needed below to place the
		// signature row directly under whichever column is taller.
		const leftColumnBottom = fy

		// ========================================================
		// RIGHT COLUMN: Bank Information box
		// ========================================================
		// claude_prompt.txt, step 2: top-aligned with the left column
		// (footerTop), placed to its right with a 4 mm gap, width
		// = W - 100 - 4 = 86 mm on A4, right edge at the right content
		// edge. Lines wider than the box's inner width wrap onto a second
		// line (splitTextToSize at the inner width, same font/size); the
		// box height is its (scaled) content height plus its existing
		// (unscaled) padding, so it follows the wrapped line count.
		const FOOTER_LEFT_COLUMN_WIDTH = 100
		const FOOTER_COLUMN_GAP = 4

		const bankBoxX = margin + FOOTER_LEFT_COLUMN_WIDTH + FOOTER_COLUMN_GAP
		const bankBoxWidth = contentWidth - FOOTER_LEFT_COLUMN_WIDTH - FOOTER_COLUMN_GAP
		const bankBoxY = footerTop
		const bankInnerWidth = bankBoxWidth - 2 * PDF_LAYOUT.bank.paddingHorizontal
		const bankContentX = bankBoxX + PDF_LAYOUT.bank.paddingHorizontal

		// FOOTER_BANK_FIXED_PADDING derives the "existing padding" from the
		// box's own original, fixed 30 mm/6-line height: 30 - titleSpacing(5)
		// - 5 x lineHeight(3.5) = 7.5 (paddingTop 5 + the box's existing
		// bottom clearance below the last line, 2.5 -- both unscaled).
		const FOOTER_BANK_FIXED_PADDING =
			PDF_LAYOUT.bank.boxHeight -
			PDF_LAYOUT.bank.titleSpacing -
			5 * PDF_LAYOUT.bank.lineHeight
		const bankTitleSpacing = PDF_LAYOUT.bank.titleSpacing * FOOTER_BODY_RATIO
		const bankLineHeight = PDF_LAYOUT.bank.lineHeight * FOOTER_BODY_RATIO

		// [Companies -> core migration] bank.address/bank.tel used to be the
		// COMPANY's own address/tel, duplicated into each BANKS[code] entry
		// (confirmed by reading the old constant) rather than sourced from
		// COMPANY itself -- now read directly from the company record,
		// which is the one real source for them either way.
		const bank = defaultBankAccount

		// claude_prompt.txt ("split the Bank Information box into two
		// parts"), Change 2: part 1 (unchanged) is the title plus these 4
		// lines; part 2 is a company-name heading (same font as the title)
		// plus the Address/Tel lines, moved out of part 1 -- same strings,
		// fallbacks and wrapping as before, just regrouped.
		const bankPart1Lines = [
			`Bank Name : ${bank?.bankName ?? '—'} (${bank?.branch ?? '—'})`,
			`Bank Address : ${bank?.bankAddress ?? '—'}`,
			`A/C Name : ${bank?.accountName ?? '—'}`,
			`A/C No : ${bank?.accountNo ?? '—'} (${bank?.accountType ?? 'Savings Account'})   ;   Swift code : ${bank?.swift ?? '—'}`,
		]
		// claude_prompt.txt ("add two phone numbers to the Tel line for
		// every company"), Change 2: appended after the company's own
		// tel number(s), skipping any of the two that already appears in
		// it (phoneNumberPresent, compared by digits only); when the
		// company has no tel at all (the existing `== null` fallback that
		// used to show an em dash), the line shows only the two added
		// numbers, with no em dash.
		const missingTel = companyDetail.tel == null
		const companyTel = companyDetail.tel ?? ''
		const extraTelNumbers = EXTRA_TEL_NUMBERS.filter(
			(number) => missingTel || !phoneNumberPresent(companyTel, number)
		)
		const telValue = missingTel
			? extraTelNumbers.join(', ')
			: [companyTel, ...extraTelNumbers].join(', ')

		const bankPart2Lines = [
			`Address : ${companyDetail.address ?? '—'}`,
			`Tel : ${telValue}`,
		]

		setFont(FOOTER_FONT.body)
		const wrappedPart1Lines = bankPart1Lines.map(
			(line) => pdf.splitTextToSize(line, bankInnerWidth) as string[]
		)
		const wrappedPart2Lines = bankPart2Lines.map(
			(line) => pdf.splitTextToSize(line, bankInnerWidth) as string[]
		)
		const totalWrappedPart1Lines = wrappedPart1Lines.reduce((sum, lines) => sum + lines.length, 0)
		const totalWrappedPart2Lines = wrappedPart2Lines.reduce((sum, lines) => sum + lines.length, 0)

		// claude_prompt.txt ("fix the overlapping divider/heading"),
		// Change 1: a real 3 mm of CLEAR SPACE between the visual bottom
		// of part 1's last line (its own baseline + the body font's own
		// descender) and the visual top of the part-2 heading (its own
		// baseline - the heading font's own ascent), with the divider
		// centered in that clear space. Ascent/descent computed from each
		// font's real size using the standard Helvetica AFM metrics
		// (ascender 718/1000 em, descender 207/1000 em) -- the only font
		// this file ever uses, bold or regular (Helvetica-Bold shares the
		// same standard ascender/descender as Helvetica).
		const HELVETICA_ASCENT_RATIO = 0.718
		const HELVETICA_DESCENT_RATIO = 0.207
		const fontHeightMM = (fontSize: number, ratio: number) =>
			(fontSize * ratio) / pdf.internal.scaleFactor
		const BANK_DIVIDER_CLEAR_SPACE = 3

		// part 1's last line's own descender + the 3 mm clear space + the
		// part-2 heading's own ascent -- replaces the previous (too
		// small) flat bankLineHeight gap that let the divider run through
		// both pieces of text.
		const part1ToPart2Gap =
			fontHeightMM(FOOTER_FONT.body, HELVETICA_DESCENT_RATIO) +
			BANK_DIVIDER_CLEAR_SPACE +
			fontHeightMM(FOOTER_FONT.heading, HELVETICA_ASCENT_RATIO)

		const boxHeight =
			FOOTER_BANK_FIXED_PADDING +
			bankTitleSpacing +
			(totalWrappedPart1Lines - 1) * bankLineHeight +
			part1ToPart2Gap + // part 1's last line -> the part-2 heading (3 mm of real clear space, divider centered in it)
			bankTitleSpacing + // part-2 heading -> its first line, same spacing as under "Bank Information:"
			(totalWrappedPart2Lines - 1) * bankLineHeight

		pdf.setDrawColor(...BORDER)
		pdf.setLineWidth(OUTER_LINE)

		pdf.rect(
			bankBoxX,
			bankBoxY,
			bankBoxWidth,
			boxHeight
		)

		setFont(FOOTER_FONT.heading, true)

		pdf.text(
			'Bank Information:',
			bankContentX,
			bankBoxY + PDF_LAYOUT.bank.paddingTop
		)

		setFont(FOOTER_FONT.body)

		let bankLineY =
			bankBoxY +
			PDF_LAYOUT.bank.paddingTop +
			bankTitleSpacing

		const drawBankLines = (wrappedLines: string[][]) => {
			wrappedLines.forEach((lines) => {
				pdf.text(lines, bankContentX, bankLineY, {
					// Matches the wrapped lines' own actual advance to
					// bankLineHeight (jsPDF's own default multi-line spacing
					// would not otherwise equal it) -- the same technique the
					// CTL item notes already use elsewhere in this file.
					lineHeightFactor:
						(bankLineHeight * pdf.internal.scaleFactor) / pdf.getFontSize(),
				})

				bankLineY += lines.length * bankLineHeight
			})
		}

		drawBankLines(wrappedPart1Lines)

		// After drawBankLines, bankLineY sits one full bankLineHeight
		// pitch past part 1's own last line's baseline -- recover that
		// baseline, then place the divider and the part-2 heading using
		// the real 3 mm clear-space gap computed above (part1ToPart2Gap),
		// not the flat pitch that used to let them overlap.
		const part1LastLineBaselineY = bankLineY - bankLineHeight
		const part1LastLineBottom =
			part1LastLineBaselineY + fontHeightMM(FOOTER_FONT.body, HELVETICA_DESCENT_RATIO)

		// Divider: same color/width as before (BORDER, INNER_LINE -- the
		// thinnest line width already used for table cell borders in this
		// PDF; OUTER_LINE is also 0.1 mm, so this is the inner-divider-
		// style one, matching e.g. the Summary's own vertical divider
		// line), spanning the box's inner width, centered in the 3 mm
		// clear space.
		const dividerY = part1LastLineBottom + BANK_DIVIDER_CLEAR_SPACE / 2
		pdf.setDrawColor(...BORDER)
		pdf.setLineWidth(INNER_LINE)
		pdf.line(bankContentX, dividerY, bankContentX + bankInnerWidth, dividerY)

		bankLineY = part1LastLineBaselineY + part1ToPart2Gap

		setFont(FOOTER_FONT.heading, true)

		pdf.text(
			companyDetail.name || '—',
			bankContentX,
			bankLineY
		)

		bankLineY += bankTitleSpacing

		setFont(FOOTER_FONT.body)

		drawBankLines(wrappedPart2Lines)

		// ========================================================
		// SIGNATURE ROW
		// ========================================================
		// claude_prompt.txt ("tighten the footer by closing the empty
		// space above the signature row"), Change 1, step 1: directly
		// below the taller of the two columns, with the same 4 mm gap
		// used between the columns themselves -- computed from each
		// column's own actual bottom for this document (not assumed), so
		// this stays correct even if real bank data ever makes the Bank
		// Information box taller than the (always-static) Remarks column.
		const bankBoxBottom = bankBoxY + boxHeight
		const rowTop = Math.max(leftColumnBottom, bankBoxBottom) + FOOTER_COLUMN_GAP

		drawSignature(rowTop)
	}

	// ========================================================
	// DRAW EVERYTHING -- a Parts set, then a CTL set, in one PDF
	// ========================================================
	// claude_prompt.txt ("split the output into a Parts set and a CTL
	// set"): each set is the old single flow's own slice (Parts: header,
	// cost table, shipping info, notes, summary; CTL: header, CTL table,
	// summary) followed by the old "did this content run into the footer"
	// check, now per set via finishSet(). A set draws only when it has its
	// own content (rule 5); the Parts set is also the fallback when the
	// quotation has neither Cost Items rows nor CTL items, reproducing
	// today's single-flow output for that case unchanged. The CTL set
	// always starts on a new page -- except when it is the very first (and
	// only) set drawn, since page 1 already exists and is still unused
	// then.
	const hasCtlItems = ctlItems.length > 0

	const footerPages: number[] = []
	let anySetDrawn = false

	const finishSet = () => {
		if (y > FOOTER_TOP) {
			pdf.addPage()
			drawPageHeader()
		}

		footerPages.push(pdf.getNumberOfPages())
	}

	// claude_prompt.txt ("show the Summary amounts only on the last set"),
	// Change 1, step 4: decided from which sets are actually produced, not
	// from the quotation's data -- the CTL set, when produced, is always
	// drawn after (and so is always the real last set); the Parts set is
	// last only when no CTL set is produced at all.
	const isCtlSetLast = hasCtlItems

	if (hasItemRows || !hasCtlItems) {
		drawPageHeader()
		drawCostTable()
		drawShippingInfo()
		drawNotes()
		drawSummary(!isCtlSetLast)
		finishSet()
		anySetDrawn = true
	}

	if (hasCtlItems) {
		if (anySetDrawn) {
			pdf.addPage()
		}

		drawPageHeader()
		drawCtlTable()
		// claude_prompt.txt ("show the red Note in the CTL set too"),
		// Change 2: the same red Note, drawn by the same function the
		// Parts set already uses (same text source, style, box), directly
		// below "CTL Total:" and before the Summary -- no shipping/
		// delivery info line here (that stays Parts-set-only, and is
		// simply never called in this branch). drawNotes() already reads
		// data.note fresh and no-ops when it is empty, and already uses
		// ensureBlockSpace (so it is kept off a page break the same way
		// the Parts set's own Note is, and the live y it advances is all
		// drawSummary/finishSet below ever read) -- nothing about it
		// needed to change to be called a second time here.
		drawNotes()
		drawSummary(isCtlSetLast)
		finishSet()
		anySetDrawn = true
	}

	for (const page of footerPages) {
		pdf.setPage(page)
		drawPageFooter()
	}

	// Continuous numbering across the whole file (both sets), computed only
	// now that every page either set may have added already exists.
	const pageCount = pdf.getNumberOfPages()

	for (let page = 1; page <= pageCount; page++) {
		pdf.setPage(page)

		pdf.setTextColor(130, 130, 130)
		pdf.setFont('helvetica', 'normal')
		pdf.setFontSize(5)

		pdf.text(
			`Page ${page} of ${pageCount}`,
			pageWidth - margin,
			pageHeight - 5,
			{ align: 'right' }
		)
	}

	// claude_prompt.txt ("Quotation PDF — wrap the Job Description text"),
	// step 6: the file name only -- each run of newline/carriage-return
	// characters becomes a single space, so a multi-line description
	// still produces a valid file name. The text actually drawn inside the
	// PDF (jobText, above) keeps its real line breaks; this does not
	// change that.
	const fileNameJobDescription = (data.jobDescription || 'draft').replace(/[\r\n]+/g, ' ')

	// Quotation No. first in the file name, e.g. "QTM202112001 - <job name> - <job description>.pdf"
	const fileNamePrefix = data.quotationNo?.trim() ? `${data.quotationNo.trim()} - ` : ''

	pdf.save(
		`${fileNamePrefix}${jobName} - ${fileNameJobDescription}.pdf`
	)
}
