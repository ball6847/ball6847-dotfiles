//go:build linux

package inventory

// On Linux warehouses the legacy category is retired.
// This init must run after the registration in inventory.go.
func init() {
	delete(categories, "legacy")
}
