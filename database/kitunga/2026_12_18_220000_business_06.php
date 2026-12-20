<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void {
        Schema::table('organizations', function(Blueprint $t) {
            $t->json('invoice_identity')->nullable();
        });
        Schema::table('sales', function(Blueprint $t) {
            $t->decimal('net_cdf',15,2)->nullable();
            $t->json('invoice_identity')->nullable();
        });
    }
    public function down(): void {
        throw new RuntimeException('Les historiques multidevises et identités doivent être conservés.');
    }
};
