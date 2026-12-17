package inventory

import "testing"

func TestAddAndShip(t *testing.T) {
	s := NewStore()
	if err := s.Add(Item{SKU: "T1", Name: "Hammer", Category: "tools", Quantity: 3, PriceCents: 1500}); err != nil {
		t.Fatal(err)
	}
	if err := s.Ship("T1", 2); err != nil {
		t.Fatal(err)
	}
	item, _ := s.Get("T1")
	if item.Quantity != 1 {
		t.Fatalf("quantity = %d, want 1", item.Quantity)
	}
}
