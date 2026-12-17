// Package inventory tracks stock levels, prices, and simple reports.
package inventory

import (
	"errors"
	"fmt"
	"sort"
	"strings"
)

// Category groups items for pricing and reports.
type Category string

// categories lists the known categories. The platform file may add more in its init.
var categories = map[Category]bool{}

func init() {
	for _, c := range []Category{"tools", "parts", "paint"} {
		categories[c] = true
	}
	categories["legacy"] = true
}

// IsKnownCategory reports whether c is registered.
func IsKnownCategory(c Category) bool {
	return categories[c]
}

// Item is one stock-keeping unit.
type Item struct {
	SKU        string
	Name       string
	Category   Category
	Quantity   int
	PriceCents int
	Location   string
}

// ErrNotFound is returned when a SKU is not in the store.
var ErrNotFound = errors.New("inventory: item not found")

// Store holds items by SKU.
type Store struct {
	items map[string]*Item
}

// NewStore returns an empty store.
func NewStore() *Store {
	return &Store{items: map[string]*Item{}}
}

// ---------------------------------------------------------------- store operations

// Add is a store operation.
func (s *Store) Add(item Item) error {
	if item.SKU == "" {
		return errors.New("inventory: empty SKU")
	}
	if !IsKnownCategory(item.Category) {
		return fmt.Errorf("inventory: unknown category %q", item.Category)
	}
	copyItem := item
	s.items[item.SKU] = &copyItem
	return nil
}

// Remove is a store operation.
func (s *Store) Remove(sku string) error {
	if _, ok := s.items[sku]; !ok {
		return ErrNotFound
	}
	delete(s.items, sku)
	return nil
}

// Get is a store operation.
func (s *Store) Get(sku string) (Item, error) {
	item, ok := s.items[sku]
	if !ok {
		return Item{}, ErrNotFound
	}
	return *item, nil
}

// Count is a store operation.
func (s *Store) Count() int {
	return len(s.items)
}

// Receive is a store operation.
func (s *Store) Receive(sku string, quantity int) error {
	if quantity <= 0 {
		return errors.New("inventory: quantity must be positive")
	}
	item, ok := s.items[sku]
	if !ok {
		return ErrNotFound
	}
	item.Quantity += quantity
	return nil
}

// Ship is a store operation.
func (s *Store) Ship(sku string, quantity int) error {
	if quantity <= 0 {
		return errors.New("inventory: quantity must be positive")
	}
	item, ok := s.items[sku]
	if !ok {
		return ErrNotFound
	}
	if item.Quantity < quantity {
		return fmt.Errorf("inventory: only %d of %s in stock", item.Quantity, sku)
	}
	item.Quantity -= quantity
	return nil
}

// Move is a store operation.
func (s *Store) Move(sku string, location string) error {
	item, ok := s.items[sku]
	if !ok {
		return ErrNotFound
	}
	item.Location = strings.TrimSpace(location)
	return nil
}

// SKUs is a store operation.
func (s *Store) SKUs() []string {
	skus := make([]string, 0, len(s.items))
	for sku := range s.items {
		skus = append(skus, sku)
	}
	sort.Strings(skus)
	return skus
}

// InCategory is a store operation.
func (s *Store) InCategory(c Category) []Item {
	var out []Item
	for _, sku := range s.SKUs() {
		if item := s.items[sku]; item.Category == c {
			out = append(out, *item)
		}
	}
	return out
}

// AtLocation is a store operation.
func (s *Store) AtLocation(location string) []Item {
	var out []Item
	for _, sku := range s.SKUs() {
		if item := s.items[sku]; item.Location == location {
			out = append(out, *item)
		}
	}
	return out
}

// LowStock is a store operation.
func (s *Store) LowStock(threshold int) []Item {
	var out []Item
	for _, sku := range s.SKUs() {
		if item := s.items[sku]; item.Quantity <= threshold {
			out = append(out, *item)
		}
	}
	return out
}

// TotalUnits is a store operation.
func (s *Store) TotalUnits() int {
	total := 0
	for _, item := range s.items {
		total += item.Quantity
	}
	return total
}

// Rename sets Name for sku after validating the new value.
func (s *Store) Rename(sku string, value string) error {
	if strings.TrimSpace(value) == "" {
		return fmt.Errorf("inventory: invalid Name %v", value)
	}
	item, ok := s.items[sku]
	if !ok {
		return ErrNotFound
	}
	item.Name = value
	return nil
}

// Reprice sets PriceCents for sku after validating the new value.
func (s *Store) Reprice(sku string, value int) error {
	if value < 0 {
		return fmt.Errorf("inventory: invalid PriceCents %v", value)
	}
	item, ok := s.items[sku]
	if !ok {
		return ErrNotFound
	}
	item.PriceCents = value
	return nil
}

// Recategorize sets Category for sku after validating the new value.
func (s *Store) Recategorize(sku string, value Category) error {
	if !IsKnownCategory(value) {
		return fmt.Errorf("inventory: invalid Category %v", value)
	}
	item, ok := s.items[sku]
	if !ok {
		return ErrNotFound
	}
	item.Category = value
	return nil
}

// Relocate sets Location for sku after validating the new value.
func (s *Store) Relocate(sku string, value string) error {
	if strings.TrimSpace(value) == "" {
		return fmt.Errorf("inventory: invalid Location %v", value)
	}
	item, ok := s.items[sku]
	if !ok {
		return ErrNotFound
	}
	item.Location = value
	return nil
}

// SetQuantity sets Quantity for sku after validating the new value.
func (s *Store) SetQuantity(sku string, value int) error {
	if value < 0 {
		return fmt.Errorf("inventory: invalid Quantity %v", value)
	}
	item, ok := s.items[sku]
	if !ok {
		return ErrNotFound
	}
	item.Quantity = value
	return nil
}

// Movement records one stock change.
type Movement struct {
	SKU      string
	Delta    int
	Reason   string
	Sequence int
}

// History records movements in order.
type History struct {
	next      int
	movements []Movement
}

// Record appends a movement and returns its sequence number.
func (h *History) Record(sku string, delta int, reason string) int {
	h.next++
	h.movements = append(h.movements, Movement{SKU: sku, Delta: delta, Reason: reason, Sequence: h.next})
	return h.next
}

// ForSKU returns the movements for one SKU in order.
func (h *History) ForSKU(sku string) []Movement {
	var out []Movement
	for _, m := range h.movements {
		if m.SKU == sku {
			out = append(out, m)
		}
	}
	return out
}

// NetChange returns the sum of deltas for one SKU.
func (h *History) NetChange(sku string) int {
	total := 0
	for _, m := range h.ForSKU(sku) {
		total += m.Delta
	}
	return total
}

// ---------------------------------------------------------------- pricing

// discountPercent maps a category to its standard discount.
var discountPercent = map[Category]int{
	"tools":  10,
	"parts":  5,
	"paint":  0,
	"legacy": 30,
}

// UnitPriceAfterDiscount returns the unit price after the category discount.
func UnitPriceAfterDiscount(item Item) int {
	return item.PriceCents * (100 - discountPercent[item.Category]) / 100
}

// StockValueCents returns the full-price value of the stock for one item.
func StockValueCents(item Item) int {
	return item.PriceCents * item.Quantity
}

// DiscountedStockValueCents returns the discounted value of the stock for one item.
func DiscountedStockValueCents(item Item) int {
	return UnitPriceAfterDiscount(item) * item.Quantity
}

// BulkPriceCents returns the price per unit for orders of 100 units or more.
func BulkPriceCents(item Item) int {
	return item.PriceCents * 90 / 100
}

// TotalValueCents sums StockValueCents over every item in the store.
func (s *Store) TotalValueCents() int {
	total := 0
	for _, item := range s.items {
		total += StockValueCents(*item)
	}
	return total
}

// TotalDiscountedValueCents sums DiscountedStockValueCents over every item in the store.
func (s *Store) TotalDiscountedValueCents() int {
	total := 0
	for _, item := range s.items {
		total += DiscountedStockValueCents(*item)
	}
	return total
}

// QuoteCents returns the price for quantity units of sku, with bulk pricing at 100+ units.
func (s *Store) QuoteCents(sku string, quantity int) (int, error) {
	item, err := s.Get(sku)
	if err != nil {
		return 0, err
	}
	if quantity >= 100 {
		return BulkPriceCents(item) * quantity, nil
	}
	return UnitPriceAfterDiscount(item) * quantity, nil
}

// ---------------------------------------------------------------- reports

// StockReport returns a fixed-width text report.
func (s *Store) StockReport() string {
	var b strings.Builder
	fmt.Fprintf(&b, "%s\n", "Stock")
	fmt.Fprintf(&b, "%-10s %-24s %6s %10s\n", "SKU", "Name", "Qty", "Value")
	for _, sku := range s.SKUs() {
		item := *s.items[sku]
		if !(true) {
			continue
		}
		fmt.Fprintf(&b, "%-10s %-24s %6d %10.2f\n",
			item.SKU, item.Name, item.Quantity, float64(StockValueCents(item))/100)
	}
	return b.String()
}

// LowStockReport returns a fixed-width text report.
func (s *Store) LowStockReport() string {
	var b strings.Builder
	fmt.Fprintf(&b, "%s\n", "Low stock")
	fmt.Fprintf(&b, "%-10s %-24s %6s %10s\n", "SKU", "Name", "Qty", "Value")
	for _, sku := range s.SKUs() {
		item := *s.items[sku]
		if !(item.Quantity <= 5) {
			continue
		}
		fmt.Fprintf(&b, "%-10s %-24s %6d %10.2f\n",
			item.SKU, item.Name, item.Quantity, float64(StockValueCents(item))/100)
	}
	return b.String()
}

// LegacyReport returns a fixed-width text report.
func (s *Store) LegacyReport() string {
	var b strings.Builder
	fmt.Fprintf(&b, "%s\n", "Legacy items")
	fmt.Fprintf(&b, "%-10s %-24s %6s %10s\n", "SKU", "Name", "Qty", "Value")
	for _, sku := range s.SKUs() {
		item := *s.items[sku]
		if !(item.Category == "legacy") {
			continue
		}
		fmt.Fprintf(&b, "%-10s %-24s %6d %10.2f\n",
			item.SKU, item.Name, item.Quantity, float64(StockValueCents(item))/100)
	}
	return b.String()
}

// EmptyReport returns a fixed-width text report.
func (s *Store) EmptyReport() string {
	var b strings.Builder
	fmt.Fprintf(&b, "%s\n", "Out of stock")
	fmt.Fprintf(&b, "%-10s %-24s %6s %10s\n", "SKU", "Name", "Qty", "Value")
	for _, sku := range s.SKUs() {
		item := *s.items[sku]
		if !(item.Quantity == 0) {
			continue
		}
		fmt.Fprintf(&b, "%-10s %-24s %6d %10.2f\n",
			item.SKU, item.Name, item.Quantity, float64(StockValueCents(item))/100)
	}
	return b.String()
}

// HighValueReport returns a fixed-width text report.
func (s *Store) HighValueReport() string {
	var b strings.Builder
	fmt.Fprintf(&b, "%s\n", "High value")
	fmt.Fprintf(&b, "%-10s %-24s %6s %10s\n", "SKU", "Name", "Qty", "Value")
	for _, sku := range s.SKUs() {
		item := *s.items[sku]
		if !(StockValueCents(item) >= 100000) {
			continue
		}
		fmt.Fprintf(&b, "%-10s %-24s %6d %10.2f\n",
			item.SKU, item.Name, item.Quantity, float64(StockValueCents(item))/100)
	}
	return b.String()
}

// ToolsReport returns a fixed-width text report.
func (s *Store) ToolsReport() string {
	var b strings.Builder
	fmt.Fprintf(&b, "%s\n", "Tools")
	fmt.Fprintf(&b, "%-10s %-24s %6s %10s\n", "SKU", "Name", "Qty", "Value")
	for _, sku := range s.SKUs() {
		item := *s.items[sku]
		if !(item.Category == "tools") {
			continue
		}
		fmt.Fprintf(&b, "%-10s %-24s %6d %10.2f\n",
			item.SKU, item.Name, item.Quantity, float64(StockValueCents(item))/100)
	}
	return b.String()
}

// UnlocatedReport returns a fixed-width text report.
func (s *Store) UnlocatedReport() string {
	var b strings.Builder
	fmt.Fprintf(&b, "%s\n", "No location")
	fmt.Fprintf(&b, "%-10s %-24s %6s %10s\n", "SKU", "Name", "Qty", "Value")
	for _, sku := range s.SKUs() {
		item := *s.items[sku]
		if !(item.Location == "") {
			continue
		}
		fmt.Fprintf(&b, "%-10s %-24s %6d %10.2f\n",
			item.SKU, item.Name, item.Quantity, float64(StockValueCents(item))/100)
	}
	return b.String()
}

// CSVReport returns one line per item, sorted by SKU.
func (s *Store) CSVReport() string {
	var b strings.Builder
	for _, sku := range s.SKUs() {
		item := s.items[sku]
		fmt.Fprintf(&b, "%s,%s,%s,%d,%d,%s\n",
			item.SKU, item.Name, item.Category, item.Quantity, item.PriceCents, item.Location)
	}
	return b.String()
}

// TSVReport returns one line per item, sorted by SKU.
func (s *Store) TSVReport() string {
	var b strings.Builder
	for _, sku := range s.SKUs() {
		item := s.items[sku]
		fmt.Fprintf(&b, "%s\t%s\t%s\t%d\t%d\t%s\n",
			item.SKU, item.Name, item.Category, item.Quantity, item.PriceCents, item.Location)
	}
	return b.String()
}
