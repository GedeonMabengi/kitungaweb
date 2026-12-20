<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void {
        // NULL means unknown. No fabricated retroactive cost or closing actor.
        Schema::table('articles', fn(Blueprint $t) => $t->decimal('stock_cost_cdf',32,8)->nullable());
        Schema::table('sale_items', fn(Blueprint $t) => $t->decimal('cost_cdf',32,8)->nullable());
        Schema::table('stock_movements', function(Blueprint $t) {
            $t->decimal('cost_cdf',32,8)->nullable();
            $t->json('purchase_packages')->nullable();
        });
        Schema::table('cash_registers', function(Blueprint $t) {
            $t->foreignId('closed_by')->nullable()->constrained('users')->restrictOnDelete();
        });
    }
    public function down(): void {
        throw new RuntimeException('Préserver les historiques de coûts et de clôtures. Restaurer une sauvegarde sur une base distincte.');
    }
};
