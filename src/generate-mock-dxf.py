import os

def generate_mock_dxf():
    lines = []
    
    # 1. Start Header Section
    lines.extend(['0', 'SECTION', '2', 'HEADER'])
    
    # Set drawing units to Meters (6)
    lines.extend(['9', '$INSUNITS', '70', '6'])
    lines.extend(['0', 'ENDSEC'])
    
    # 2. Start Tables Section (to declare layers)
    lines.extend(['0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', '3'])
    
    # Layer: WALLS (Color 7 = White/Black)
    lines.extend(['0', 'LAYER', '2', 'WALLS', '70', '0', '62', '7'])
    
    # Layer: PARTITIONS (Color 1 = Red)
    lines.extend(['0', 'LAYER', '2', 'PARTITIONS', '70', '0', '62', '1'])
    
    # Layer: STRUCTURE (Color 4 = Cyan)
    lines.extend(['0', 'LAYER', '2', 'STRUCTURE', '70', '0', '62', '4'])
    
    lines.extend(['0', 'ENDTAB', '0', 'ENDSEC'])
    
    # 3. Start Entities Section
    lines.extend(['0', 'SECTION', '2', 'ENTITIES'])
    
    def add_line(layer, x1, y1, x2, y2):
        lines.extend([
            '0', 'LINE',
            '8', layer,
            '10', str(x1), '20', str(y1), '30', '0.0',
            '11', str(x2), '21', str(y2), '31', '0.0'
        ])
        
    def add_square_column(layer, min_x, min_y, max_x, max_y):
        lines.extend([
            '0', 'LWPOLYLINE',
            '8', layer,
            '90', '4',  # 4 vertices
            '70', '1',  # Closed shape flag
            '10', str(min_x), '20', str(min_y),
            '10', str(max_x), '20', str(min_y),
            '10', str(max_x), '20', str(max_y),
            '10', str(min_x), '20', str(max_y)
        ])

    # =========================================================================
    # LAYER: WALLS (Strategy A - Line-to-Box Thickening)
    # Outer perimeter: 20m x 12m rectangle
    # =========================================================================
    add_line('WALLS', 0, 0, 20, 0)
    add_line('WALLS', 20, 0, 20, 12)
    add_line('WALLS', 20, 12, 0, 12)
    add_line('WALLS', 0, 12, 0, 0)

    # =========================================================================
    # LAYER: PARTITIONS (Strategy A - Room dividers)
    # =========================================================================
    add_line('PARTITIONS', 10, 0, 10, 8)
    add_line('PARTITIONS', 0, 6, 5, 6)
    add_line('PARTITIONS', 5, 6, 5, 0)
    add_line('PARTITIONS', 10, 8, 15, 8)
    add_line('PARTITIONS', 15, 8, 15, 12)

    # =========================================================================
    # LAYER: STRUCTURE (Strategy B - Closed Boundary Extrusion)
    # Square columns (0.8m x 0.8m)
    # =========================================================================
    add_square_column('STRUCTURE', 3.6, 8.6, 4.4, 9.4)
    add_square_column('STRUCTURE', 15.6, 3.6, 16.4, 4.4)

    # Close Entities Section and End of File
    lines.extend(['0', 'ENDSEC', '0', 'EOF'])
    
    return '\n'.join(lines)

# Write output file
dxf_content = generate_mock_dxf()
with open('/workspace/scratch/mock-floorplan.dxf', 'w', encoding='utf-8') as f:
    f.write(dxf_content)

print("Successfully generated mock-floorplan.dxf!")
